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
function packageState(){
 try {
  const [status,version]=execFileSync('/usr/bin/dpkg-query',['-W','-f=${Status}\t${Version}',packageName],{encoding:'utf8',timeout:3000,stdio:['ignore','pipe','ignore']}).trim().split('\t');
  return {status,version};
 }catch(e){if(e.status===1)return null;return {status:'unknown',version:''};}
}
function modeFor(marker,pkg){
 if(!pkg&&!marker)return 'fresh';
 if(!pkg||!['0.3.2','0.3.3','0.3.4','0.3.5','0.4.0','0.4.1','0.4.2',targetVersion].includes(pkg.version))return 'blocked';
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
  if(m[2]&&(name!==packageName||!['repair','update'].includes(mode)||!['0.3.2','0.3.3','0.3.4','0.3.5','0.4.0','0.4.1','0.4.2',targetVersion].includes(m[2])))throw Error('APT benötigt ein Upgrade vorhandener Pakete. Keine automatische Änderung.');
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
const units=['pironman5-fan-control.socket','pironman5.service','pironman5-fan-control.service','pironman5-control.service'];
const opts={timeout:30000,maxBuffer:1024*1024,env:{...process.env,LC_ALL:'C',DEBIAN_FRONTEND:'noninteractive'}};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function interfacesReady(){
 return ['/dev/i2c-1','/dev/spidev0.0'].every(p=>{try{return fs.statSync(p).isCharacterDevice();}catch{return false;}});
}
async function serviceStates(){
 return Object.fromEntries(await Promise.all(units.map(async unit=>{
  const {stdout}=await exec('/usr/bin/systemctl',['show','--property=LoadState','--property=ActiveState',unit],{...opts,timeout:5000});
  const fields=Object.fromEntries(stdout.trim().split(/\r?\n/).map(line=>line.split('=')));
  if(fields.LoadState!=='loaded')throw Error('Unbekannter oder fehlender Dienst: '+unit);
  if(!['active','inactive','failed','activating','deactivating','reloading'].includes(fields.ActiveState))throw Error('Unbekannter Dienstzustand: '+unit);
  return [unit,fields.ActiveState];
 })));
}
async function apiReady(){
 try{
  const res=await fetch('http://127.0.0.1:8095/api/status',{signal:AbortSignal.timeout(2500),redirect:'error'});
  if(!res.ok)return false;
  const d=await res.json();
  return !!(d?.config&&typeof d.config==='object'&&d?.sensors&&typeof d.sensors==='object');
 }catch{return false;}
}
function recoveryPlan(states,api){
 if(units.some(unit=>['activating','deactivating','reloading'].includes(states[unit])))return [];
 if(units.some(unit=>!['active','inactive','failed'].includes(states[unit])))throw Error('Unbekannter Dienstzustand.');
 const plan=units.filter(unit=>states[unit]!=='active').map(unit=>['start',unit]);
 // Do not restart a working service just because another unit is down.
 if(!plan.length&&!api)plan.push(['restart','pironman5-control.service']);
 return plan;
}
class HardwareSetup {
 constructor(a){
  this.a=a;this.busy=false;this.checking=false;this.last='Hardware wird geprüft …';this.timer=null;
  this.setupAttempted=false;this.recoveryAttempted=false;this.stopping=false;
 }
 status(){return this.last;}
 async publish(value){
  const changed=this.last!==value;this.last=value;
  if(!this.stopping)await this.a.setStateChangedAsync('info.setupStatus',{val:value,ack:true});
  if(changed&&!this.stopping)this.a.log.info('Hardware: '+value);
 }
 snapshot(){
  return {marker:read(stateDir+'/status'),pkg:packageState(),bootPending:read(stateDir+'/boot-id')!==''&&read(stateDir+'/boot-id')===read('/proc/sys/kernel/random/boot_id')};
 }
 async start(){
  await this.a.setObjectNotExistsAsync('info.setupStatus',{type:'state',common:{name:'Hardwareinstallation',type:'string',role:'text',read:true,write:false},native:{}});
  if(this.stopping)return;
  await this.publish('Hardware wird geprüft …');
  // No privileged work during npm install: only on enabled adapter startup.
  this.timer=setInterval(()=>this.evaluate().catch(e=>this.a.log.error(String(e.message||e))),15000);
  await this.evaluate();
 }
 stop(){this.stopping=true;clearInterval(this.timer);}
 assertRunning(){if(this.stopping)throw Error('Adapter wird beendet.');}
 run(command,args,options=opts){return exec(command,args,options);}
 spawnInstall(args,options){return spawn('/usr/bin/sudo',args,options);}
 verifyPackage(){checkHash();}
 async preflight(expected){
  const preflight=await this.run('/bin/bash',[path.join(__dirname,'../installer/debian/preflight.sh'),'auto'],opts);
  if(preflight.stdout.trim()!==expected)throw Error('Hardwarestatus und Vorprüfung stimmen nicht überein.');
 }
 getInterfaces(){return interfacesReady();}
 getServices(){return serviceStates();}
 getApi(){return apiReady();}
 pause(ms){return delay(ms);}
 async recover(plan){
  // Only existing managed, root-owned layout; no arbitrary commands or new sudo rules.
  await this.preflight('update');
  for(const [action,unit] of plan){
   if(!units.includes(unit)||!['start','restart'].includes(action)||(action==='restart'&&unit!=='pironman5-control.service'))throw Error('Unzulässige Dienstaktion.');
   await this.run('/usr/bin/sudo',['-n','-l','/usr/bin/systemctl',action,unit],opts);
  }
  for(const [action,unit] of plan){
   this.assertRunning();
   // A service might have recovered by itself meanwhile. Avoid restarting it needlessly.
   const states=await this.getServices();
   if(action==='start'&&states[unit]==='active')continue;
   if(action==='restart'&&await this.getApi())continue;
   await this.run('/usr/bin/sudo',['-n','/usr/bin/systemctl',action,unit],{...opts,timeout:60000});
  }
 }
 async health(snapshot){
  const version=snapshot.pkg.version;
  const prefix='Hardware '+version+' ';
  if(!this.getInterfaces()){
   await this.publish(prefix+(snapshot.marker==='ready-reboot'&&snapshot.bootPending?'installiert – I2C/SPI fehlen, manueller Neustart erforderlich.':'installiert – I2C/SPI nicht verfügbar. Boot-Konfiguration prüfen.'));
   return;
  }
  let states=await this.getServices(),api=await this.getApi();
  const healthy=()=>units.every(unit=>states[unit]==='active')&&api;
  if(healthy()){
   this.recoveryAttempted=false;
   await this.publish(prefix+'aktuell – alle Dienste aktiv, lokale API verbunden.');
   return;
  }
  if(units.some(unit=>['activating','deactivating','reloading'].includes(states[unit]))){
   await this.publish(prefix+'aktuell – Dienste wechseln ihren Zustand …');return;
  }
  if(this.recoveryAttempted){
   // Preserve the actual failure reason instead of repeatedly trying sudo or restarting.
   if(!this.last.startsWith('Abbruch:'))await this.publish(prefix+'installiert – Dienst oder API nicht erreichbar. Protokoll prüfen.');
   return;
  }
  await this.publish(prefix+'installiert – Dienststatus wird geprüft …');
  // Give systemd auto-restart and the HTTP service time to settle.
  await this.pause(3000);this.assertRunning();
  states=await this.getServices();api=await this.getApi();
  if(healthy()){
   this.recoveryAttempted=false;
   await this.publish(prefix+'aktuell – alle Dienste aktiv, lokale API verbunden.');return;
  }
  const plan=recoveryPlan(states,api);
  if(!plan.length)return;
  this.recoveryAttempted=true;
  await this.publish(prefix+'installiert – automatische Dienstreparatur läuft …');
  await this.recover(plan);
  await this.pause(3000);this.assertRunning();
  states=await this.getServices();api=await this.getApi();
  if(healthy()){
   this.recoveryAttempted=false;
   await this.publish(prefix+'aktuell – alle Dienste aktiv, lokale API verbunden.');
  }else throw Error('Dienstreparatur nicht bestätigt. Pironman-Dienstprotokolle prüfen.');
 }
 async evaluate(){
  if(this.checking||this.stopping)return;
  this.checking=true;
  try{
   let snapshot=this.snapshot(),mode=modeFor(snapshot.marker,snapshot.pkg);
   if(mode==='blocked'){
    if(!this.last.startsWith('Abbruch:'))await this.publish('Unbekannter Hardwarestatus – keine automatische Änderung. Installationsprotokoll prüfen.');
    return;
   }
   if(mode!=='current'){
    if(this.setupAttempted)return; // At most one package attempt per adapter start.
    this.setupAttempted=true;
    await this.publish(({fresh:'Erstinstallation',update:'Hardwareupdate',repair:'Reparatur'}[mode])+': automatische Vorprüfung läuft …');
    await this.install(mode,snapshot.pkg);
    this.assertRunning();
    snapshot=this.snapshot();mode=modeFor(snapshot.marker,snapshot.pkg);
    if(mode!=='current')throw Error('Hardwarepaket nach Installation nicht bestätigt. Installationsprotokoll prüfen.');
   }
   await this.health(snapshot);
  }catch(e){
   if(!this.stopping){
    const reason=String(e.stderr||e.message||e).trim().slice(-1800);
    if(this.last!=='Abbruch: '+reason){
     await this.publish('Abbruch: '+reason);
     this.a.log.error('Hardware: '+reason);
    }
   }
  }finally{this.checking=false;}
 }
 async install(mode,pkg){
  if(this.busy)throw Error('Hardwareinstallation läuft bereits.');
  if(!['fresh','update','repair'].includes(mode))throw Error('Unbekannter Hardwarestatus.');
  this.busy=true;
  try{
   this.verifyPackage();
   await this.preflight(mode);
   await this.run('/usr/bin/python3',['-B',path.join(__dirname,'../installer/debian/network.py')],opts);
   this.assertRunning();
   const args=['--no-install-recommends','--no-remove',...(mode==='repair'&&pkg.version===targetVersion?['--reinstall']:[]),'install',packageFile];
   await this.run('/usr/bin/sudo',['-n','-l','/usr/bin/apt-get','-y',...args],opts);
   const plan=await this.run('/usr/bin/apt-get',['-s',...args],{...opts,timeout:60000});
   validatePlan(plan.stdout,mode);
   if((mode!=='repair'||pkg.version!==targetVersion)&&!plan.stdout.split(/\r?\n/).some(line=>line.match(/^Inst (\S+)(?: \[[^\]]+\])? \(\S+/)?.[1]?.split(':')[0]===packageName))throw Error('APT plant die Zielversion nicht ein.');
   this.assertRunning();
   await this.publish('Hardwareinstallation läuft – bitte ioBroker nicht neu starten.');
   this.assertRunning();
   const child=this.spawnInstall(['-n','/usr/bin/apt-get','-y',...args],{shell:false,stdio:['ignore','pipe','pipe'],env:opts.env});
   let tail='';
   for(const stream of [child.stdout,child.stderr])stream.on('data',d=>{tail=(tail+d.toString()).slice(-4000);});
   await new Promise((resolve,reject)=>{
    child.once('error',reject);child.once('close',code=>code===0?resolve():reject(Error('APT-Installation fehlgeschlagen ('+code+'): '+tail)));
   });
  }finally{this.busy=false;}
 }
 message(obj){
  if(!obj?.callback||!isAdmin(obj.from))return;
  if(obj.command==='hardwareStatus')this.a.sendTo(obj.from,obj.command,{result:this.status()},obj.callback);
  // A stale pre-0.3.9 Admin page may still offer the old button. No second install.
  if(obj.command==='hardwareInstall')this.a.sendTo(obj.from,obj.command,{error:'Hardware wird automatisch geprüft und eingerichtet. Status unter info.setupStatus.'},obj.callback);
 }
}
module.exports={HardwareSetup,validatePlan,checkHash,modeFor,recoveryPlan,units};
