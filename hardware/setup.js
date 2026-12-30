'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const packageFile=path.join(__dirname,'pironman5-control-hardware_0.3.2_arm64.deb');
const stateDir='/var/lib/pironman5-hardware';
const read=p=>{try{return fs.readFileSync(p,'utf8').trim();}catch{return '';}};
const isAdmin=from=>typeof from==='string' && /^(?:system\.adapter\.)?admin\.\d+$/.test(from);
const approved=obj=>isAdmin(obj?.from) && obj?.message?.confirmed===true;
function validatePlan(plan){
 if (/^(?:Remv |Inst (?:influxdb[^ ]*|pm-dashboard|iobroker[^ ]*|nodejs)(?: |:))/m.test(plan)) throw Error('APT-Plan enthält unerwartete Änderungen.');
 // Do not silently upgrade existing OS packages as part of hardware setup.
 if (/^Inst \S+ \[/m.test(plan)) throw Error('APT benötigt ein Upgrade vorhandener Pakete. Keine automatische Änderung.');
}
function checkHash(){
 const expected=read(path.join(__dirname,'SHA256SUMS')).split(/\s+/)[0];
 const actual=crypto.createHash('sha256').update(fs.readFileSync(packageFile)).digest('hex');
 if (!/^[0-9a-f]{64}$/.test(expected)||actual!==expected)throw Error('Debian-Paket: Prüfsumme falsch.');
}
class HardwareSetup {
 constructor(a){this.a=a;this.busy=false;this.last='';this.timer=null;}
 status(){
  if(this.busy)return this.last||'Installation läuft …';
  const marker=read(stateDir+'/status');
  if(marker==='ready-reboot'){
   if(read(stateDir+'/boot-id')===read('/proc/sys/kernel/random/boot_id'))return 'Installation abgeschlossen – Neustart erforderlich.';
   return 'Hardware installiert. API-Verbindung unter info.connection prüfen.';
  }
  if(marker==='failed'||marker==='installing')return 'Installation unterbrochen oder fehlgeschlagen. Keine Wiederholung; Installationsprotokoll prüfen.';
  return this.last||'Hardware noch nicht eingerichtet. Erstinstallation nur auf gesicherter Test-SD; NVMe darf nicht eingehängt oder aktiv sein.';
 }
 async refresh(){await this.a.setStateChangedAsync('info.setupStatus',{val:this.status(),ack:true});}
 async start(){
  await this.a.setObjectNotExistsAsync('info.setupStatus',{type:'state',common:{name:'Hardwareinstallation',type:'string',role:'text',read:true,write:false},native:{}});
  await this.refresh();
  this.timer=setInterval(()=>this.refresh().catch(()=>{}),5000);
 }
 stop(){clearInterval(this.timer);}
 async install(){
  if(this.busy||read(stateDir+'/status'))throw Error('Keine erneute automatische Installation.');
  this.busy=true;this.last='Vorprüfung läuft …';
  try{
   await this.refresh();
   const opts={timeout:30000,maxBuffer:1024*1024};
   checkHash();
   await exec('/bin/bash',[path.join(__dirname,'../installer/debian/preflight.sh')],opts);
   await exec('/usr/bin/python3',['-B',path.join(__dirname,'../installer/debian/network.py')],opts);
   await exec('/usr/bin/sudo',['-n','-l','/usr/bin/apt-get'],opts);
   const args=['--no-install-recommends','--no-remove','install',packageFile];
   const plan=await exec('/usr/bin/apt-get',['-s',...args],{...opts,timeout:60000});
   validatePlan(plan.stdout);
   this.last='Hardwareinstallation läuft – bitte ioBroker nicht neu starten.';
   await this.refresh();
   const child=spawn('/usr/bin/sudo',['-n','/usr/bin/apt-get','-y',...args],{shell:false,stdio:['ignore','pipe','pipe']});
   let tail='';
   for(const stream of [child.stdout,child.stderr])stream.on('data',d=>{tail=(tail+d.toString()).slice(-4000);});
   await new Promise((resolve,reject)=>{
    child.once('error',reject);child.once('close',code=>code===0?resolve():reject(Error('APT-Installation fehlgeschlagen ('+code+'): '+tail)));
   });
   this.last='Paket installiert. Status prüfen.';
   this.a.log.info(this.last);
  }catch(e){this.last='Abbruch: '+String(e.stderr||e.message).slice(-1800);this.a.log.error(this.last);}
  finally{this.busy=false;await this.refresh().catch(()=>{});}
 }
 message(obj){
  if(!obj?.callback||!isAdmin(obj.from))return;
  if(obj.command==='hardwareStatus')this.a.sendTo(obj.from,obj.command,{result:this.status()},obj.callback);
  if(obj.command==='hardwareInstall'){
   if(!approved(obj)||this.busy||read(stateDir+'/status'))return this.a.sendTo(obj.from,obj.command,{error:'Bestätigung fehlt, Installation läuft bereits oder Hardwarestatus vorhanden.'},obj.callback);
   this.install().catch(e=>this.a.log.error(e.message));
   this.a.sendTo(obj.from,obj.command,{result:'started'},obj.callback);
  }
 }
}
module.exports={HardwareSetup,validatePlan,approved,checkHash};
