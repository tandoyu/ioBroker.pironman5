'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFile,execFileSync,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const targetVersion=require('../package.json').pironmanHardwareVersion;
const packageName='pironman5-control-hardware';
const packageFile=path.join(__dirname,packageName+'_'+targetVersion+'_arm64.deb');
const stateDir='/var/lib/pironman5-hardware';
const read=p=>{try{return fs.readFileSync(p,'utf8').trim();}catch{return '';}};
const isAdmin=from=>typeof from==='string' && /^(?:system\.adapter\.)?admin\.\d+$/.test(from);
const approved=obj=>isAdmin(obj?.from) && obj?.message?.confirmed===true;
function packageState(){
 try {
  const [status,version]=execFileSync('/usr/bin/dpkg-query',['-W','-f=${Status}\t${Version}',packageName],{encoding:'utf8',timeout:3000,stdio:['ignore','pipe','ignore']}).trim().split('\t');
  return {status,version};
 }catch(e){if(e.status===1)return null;return {status:'unknown',version:''};}
}
function modeFor(marker,pkg){
 if(!pkg&&!marker)return 'fresh';
 if(!pkg||!['0.3.2','0.3.3','0.3.4',targetVersion].includes(pkg.version))return 'blocked';
 if(['ready-reboot','ready-live','ready-start-error'].includes(marker)&&pkg.status==='install ok installed')return pkg.version===targetVersion?'current':'update';
 if(marker==='failed'&&['install ok half-configured','install ok unpacked','install ok half-installed','install reinstreq half-installed'].includes(pkg.status))return 'repair';
 return 'blocked';
}
function validatePlan(plan,mode='fresh'){
 const inst=new Set();
 for(const line of plan.split(/\r?\n/)){
  if(/^Remv |^Purg /.test(line))throw Error('APT-Plan enthält Paketentfernungen.');
  const m=line.match(/^Inst (\S+)(?: \[([^\]]+)\])? \((\S+)/);
  if(!m){if(line.startsWith('Inst '))throw Error('Unbekannter APT-Plan.');continue;}
  const name=m[1].split(':')[0];inst.add(name);
  if(/^(?:influxdb.*|pm-dashboard|iobroker.*|nodejs)$/.test(name))throw Error('APT-Plan enthält unerwartete Änderungen.');
  if(name===packageName&&m[3]!==targetVersion)throw Error('Falsche Hardware-Zielversion im APT-Plan.');
  if(m[2]&&(name!==packageName||!['repair','update'].includes(mode)||!['0.3.2','0.3.3','0.3.4',targetVersion].includes(m[2])))throw Error('APT benötigt ein Upgrade vorhandener Pakete. Keine automatische Änderung.');
 }
 for(const line of plan.split(/\r?\n/)){
  const m=line.match(/^Conf (\S+) /);
  if(m&&!inst.has(m[1].split(':')[0])&&m[1].split(':')[0]!==packageName)throw Error('APT würde ein fremdes, unvollständiges Paket konfigurieren.');
 }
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
  const pkg=packageState();
  const mode=modeFor(marker,pkg);
  if(this.last.startsWith('Abbruch:'))return this.last;
  if(mode==='current'){
   if(marker==='ready-start-error'&&read(stateDir+'/boot-id')===read('/proc/sys/kernel/random/boot_id'))return 'Hardware '+pkg.version+' installiert – Dienststart fehlgeschlagen. Installationsprotokoll prüfen.';
   if(marker==='ready-reboot'&&read(stateDir+'/boot-id')===read('/proc/sys/kernel/random/boot_id'))return 'Hardware '+pkg.version+' installiert – Neustart erforderlich.';
   return 'Hardware '+pkg.version+' aktuell. API-Verbindung unter info.connection prüfen.';
  }
  if(mode==='update')return 'Hardware '+pkg.version+' installiert; Update auf '+targetVersion+' verfügbar.';
  if(mode==='repair')return 'Unvollständige Hardware '+pkg.version+' erkannt. Reparatur über Hardware-Schaltfläche möglich; Vorprüfung entscheidet.';
  if(mode==='blocked')return 'Unbekannter Hardwarestatus. Keine automatische Änderung; Installationsprotokoll prüfen.';
  return this.last||'Hardware noch nicht eingerichtet. Erstinstallation nur auf gesicherter Test-SD.';
 }
 async refresh(){await this.a.setStateChangedAsync('info.setupStatus',{val:this.status(),ack:true});}
 async start(){
  await this.a.setObjectNotExistsAsync('info.setupStatus',{type:'state',common:{name:'Hardwareinstallation',type:'string',role:'text',read:true,write:false},native:{}});
  await this.refresh();
  this.timer=setInterval(()=>this.refresh().catch(()=>{}),5000);
 }
 stop(){clearInterval(this.timer);}
 async install(){
  if(this.busy)throw Error('Hardwareinstallation läuft bereits.');
  const pkg=packageState();
  const mode=modeFor(read(stateDir+'/status'),pkg);
  if(mode==='current'){this.last='Hardware bereits aktuell.';await this.refresh();return;}
  if(mode==='blocked')throw Error('Unbekannter Hardwarestatus. Keine automatische Änderung.');
  this.busy=true;this.last='Vorprüfung läuft …';
  try{
   await this.refresh();
   const opts={timeout:30000,maxBuffer:1024*1024,env:{...process.env,LC_ALL:'C'}};
   checkHash();
   const preflight=await exec('/bin/bash',[path.join(__dirname,'../installer/debian/preflight.sh'),'auto'],opts);
   if(preflight.stdout.trim()!==mode)throw Error('Hardwarestatus und Vorprüfung stimmen nicht überein.');
   await exec('/usr/bin/python3',['-B',path.join(__dirname,'../installer/debian/network.py')],opts);
   await exec('/usr/bin/sudo',['-n','-l','/usr/bin/apt-get'],opts);
   const args=['--no-install-recommends','--no-remove',...(mode==='repair'&&pkg.version===targetVersion?['--reinstall']:[]),'install',packageFile];
   const plan=await exec('/usr/bin/apt-get',['-s',...args],{...opts,timeout:60000});
   validatePlan(plan.stdout,mode);
   if((mode!=='repair'||pkg.version!==targetVersion)&&!plan.stdout.split(/\r?\n/).some(line=>line.match(/^Inst (\S+)(?: \[[^\]]+\])? \((\S+)/)?.[1]?.split(':')[0]===packageName))throw Error('APT plant die Zielversion nicht ein.');
   this.last='Hardwareinstallation läuft – bitte ioBroker nicht neu starten.';
   await this.refresh();
   const child=spawn('/usr/bin/sudo',['-n','/usr/bin/apt-get','-y',...args],{shell:false,stdio:['ignore','pipe','pipe'],env:opts.env});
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
   if(!approved(obj)||this.busy)return this.a.sendTo(obj.from,obj.command,{error:'Bestätigung fehlt oder Installation läuft bereits.'},obj.callback);
   if(modeFor(read(stateDir+'/status'),packageState())==='blocked')return this.a.sendTo(obj.from,obj.command,{error:'Unbekannter Hardwarestatus. Keine automatische Änderung.'},obj.callback);
   this.install().catch(e=>this.a.log.error(e.message));
   this.a.sendTo(obj.from,obj.command,{result:'started'},obj.callback);
  }
 }
}
module.exports={HardwareSetup,validatePlan,approved,checkHash,modeFor};
