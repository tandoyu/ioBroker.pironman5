'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validatePlan,checkHash,modeFor,HardwareSetup,units,recoveryPlan}=require('../hardware/setup');
test('refuse APT removal, critical packages and upgrades',()=>{
 validatePlan('Inst liblgpio-dev (0.2.2 Debian)');
 for(const plan of ['Remv x','Inst influxdb2 (2)','Inst nodejs (24)','Inst python3 [3.13] (3.14)'])assert.throws(()=>validatePlan(plan));
});
test('bundled package hash matches and adapter-only update retains hardware target',()=>{checkHash();assert.equal(require('../package.json').pironmanHardwareVersion,'0.4.3');});

test('recognize supported fresh, repair, update, no-op and blocked package states',()=>{
 const pkg=(version,status='install ok installed')=>({version,status});
 assert.equal(modeFor('',null),'fresh');
 assert.equal(modeFor('failed',pkg('0.3.2','install ok half-configured')),'repair');
 assert.equal(modeFor('failed',pkg('0.3.4','install ok half-configured')),'repair');
 assert.equal(modeFor('ready-reboot',pkg('0.3.3')),'update');
 assert.equal(modeFor('ready-reboot',pkg('0.3.4')),'update');
 assert.equal(modeFor('ready-live',pkg('0.3.5')),'update');
 assert.equal(modeFor('ready-live',pkg('0.4.0')),'update');
 assert.equal(modeFor('ready-live',pkg('0.4.1')),'update');
 assert.equal(modeFor('ready-live',pkg('0.4.2')),'update');
 for(const marker of ['ready-reboot','ready-live','ready-start-error'])assert.equal(modeFor(marker,pkg('0.4.3')),'current');
 for(const args of [['installing',pkg('0.3.2','install ok half-configured')],['failed',null],['ready-reboot',pkg('0.4.4')],['failed',pkg('0.3.2')],['',pkg('0.3.3')]])assert.equal(modeFor(...args),'blocked');
});
test('allow only own hardware update and reject unrelated pending configuration',()=>{
 const plan='Inst pironman5-control-hardware [0.3.4] (0.4.3 local-deb [arm64])\nConf pironman5-control-hardware (0.4.3 local-deb [arm64])';
 validatePlan(plan,'repair');
 validatePlan(plan,'update');
 assert.throws(()=>validatePlan(plan,'fresh'));
 assert.throws(()=>validatePlan(plan.replace('(0.4.3','(0.4.4'),'repair'));
 assert.throws(()=>validatePlan(plan+'\nConf unrelated-package (1 Debian)','repair'));
 assert.throws(()=>validatePlan(plan+'\nInst python3 [3.13] (3.14 Debian)','repair'));
});
const {EventEmitter}=require('node:events');
const target='0.4.3';
const installed=(version=target)=>({marker:'ready-live',pkg:{status:'install ok installed',version},bootPending:false});
function fixture(snapshot=installed()){
 const results=[],logs=[],calls=[],replies=[];
 const a={log:{info:m=>logs.push(m),error:m=>logs.push(m)},async setObjectNotExistsAsync(){},async setStateChangedAsync(id,state){results.push(state.val);},sendTo(from,command,result){replies.push(result);}};
 const setup=new HardwareSetup(a);
 let state=snapshot,services=Object.fromEntries(units.map(unit=>[unit,'active'])),api=true,interfaces=true;
 setup.snapshot=()=>state;
 setup.getInterfaces=()=>interfaces;
 setup.getServices=async()=>({...services});
 setup.getApi=async()=>api;
 setup.pause=async()=>{};
 setup.install=async(mode,pkg)=>{calls.push(['install',mode,pkg?.version]);state=installed();};
 setup.recover=async plan=>{calls.push(['recover',plan]);services=Object.fromEntries(units.map(unit=>[unit,'active']));api=true;};
 return {a,setup,results,logs,calls,replies,setState:v=>state=v,setServices:v=>Object.assign(services,v),setApi:v=>api=v,setInterfaces:v=>interfaces=v};
}
test('enabled adapter start automatically installs fresh hardware; subsequent checks leave healthy system alone',async()=>{
 const f=fixture({marker:'',pkg:null,bootPending:false});
 try{
  await f.setup.start();
  assert.deepEqual(f.calls,[['install','fresh',undefined]]);
  assert.match(f.setup.status(),/alle Dienste aktiv/);
  await f.setup.evaluate();
  assert.equal(f.calls.length,1);
 }finally{f.setup.stop();}
});
test('automatic update and known repair are classified without an installation button',async()=>{
 for(const [snap,mode] of [[installed('0.3.4'),'update'],[{marker:'failed',pkg:{version:'0.3.4',status:'install ok half-configured'}},'repair']]){
  const f=fixture(snap);
  await f.setup.evaluate();
  assert.equal(f.calls[0][1],mode);assert.match(f.setup.status(),/aktuell/);
 }
});
test('current hardware is a no-op; unknown layouts are never modified',async()=>{
 const f=fixture();await f.setup.evaluate();assert.deepEqual(f.calls,[]);
 f.setState(installed('0.4.4'));await f.setup.evaluate();assert.deepEqual(f.calls,[]);assert.match(f.setup.status(),/Unbekannter/);
});
test('package failure is reported; no repeated automatic attempt in same adapter run',async()=>{
 const f=fixture({marker:'',pkg:null});
 f.setup.install=async()=>{f.calls.push('attempt');throw Error('Vorprüfung verweigert');};
 await f.setup.evaluate();await f.setup.evaluate();
 assert.deepEqual(f.calls,['attempt']);assert.match(f.setup.status(),/Vorprüfung verweigert/);
});
test('missing interfaces request manual reboot only when recorded by installer on current boot',async()=>{
 const f=fixture({...installed(),marker:'ready-reboot',bootPending:true});f.setInterfaces(false);
 await f.setup.evaluate();assert.deepEqual(f.calls,[]);assert.match(f.setup.status(),/manueller Neustart/);
 f.setState({...installed(),marker:'ready-reboot',bootPending:false});
 await f.setup.evaluate();assert.match(f.setup.status(),/Boot-Konfiguration prüfen/);
});
test('failed unit started individually; healthy units are never restarted',async()=>{
 const f=fixture();f.setServices({'pironman5.service':'failed'});f.setApi(false);
 await f.setup.evaluate();
 assert.deepEqual(f.calls,[['recover',[['start','pironman5.service']]]]);
 assert.match(f.setup.status(),/alle Dienste aktiv/);
});
test('API failure while all services active gets one targeted restart; persistent failure is not retried',async()=>{
 const f=fixture();f.setApi(false);
 f.setup.recover=async plan=>{f.calls.push(plan);throw Error('sudo nicht erlaubt');};
 await f.setup.evaluate();await f.setup.evaluate();
 assert.deepEqual(f.calls,[[['restart','pironman5-control.service']]]);
 assert.match(f.setup.status(),/sudo nicht erlaubt/);
 f.setApi(true);await f.setup.evaluate();assert.match(f.setup.status(),/alle Dienste aktiv/);
});
test('transitional systemd state does not trigger a restart; stale setup button does not install',async()=>{
 const f=fixture();f.setServices({'pironman5.service':'activating'});await f.setup.evaluate();
 assert.deepEqual(f.calls,[]);assert.match(f.setup.status(),/wechseln/);
 f.setup.message({from:'system.adapter.admin.0',command:'hardwareInstall',callback:{id:1},message:{confirmed:true}});
 assert.match(f.replies[0].error,/automatisch/);assert.deepEqual(f.calls,[]);
 f.setup.message({from:'system.adapter.javascript.0',command:'hardwareInstall',callback:{id:1},message:{confirmed:true}});
 assert.equal(f.replies.length,1);
});
test('package operations use preflight, exact permission check and safe APT plan; no actual subprocesses in test',async()=>{
 const f=fixture({marker:'',pkg:null}); delete f.setup.install;
 const calls=[];
 f.setup.verifyPackage=()=>calls.push(['hash']);
 f.setup.preflight=async mode=>calls.push(['preflight',mode]);
 f.setup.run=async (command,args)=>{
  calls.push([command,args]);
  if(command==='/usr/bin/apt-get')return {stdout:'Inst pironman5-control-hardware (0.4.3 local-deb [arm64])'};
  return {stdout:''};
 };
 f.setup.spawnInstall=(args,options)=>{
  calls.push(['spawn',args,options.shell]);
  const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();
  queueMicrotask(()=>child.emit('close',0));return child;
 };
 await f.setup.install('fresh',null);
 assert.deepEqual(calls.slice(0,2),[['hash'],['preflight','fresh']]);
 const spawned=calls.at(-1);
 assert.equal(spawned[0],'spawn');assert.equal(spawned[2],false);assert.ok(spawned[1].includes('--no-remove'));
 assert.deepEqual(calls.find(c=>c[0]==='/usr/bin/sudo')[1],['-n','-l',...spawned[1].slice(1)]);
 f.setup.run=async (command,args)=>({stdout:command==='/usr/bin/apt-get'?'Remv influxdb2':''});
 await assert.rejects(f.setup.install('fresh',null),/Paketentfernungen/);
 assert.equal(calls.filter(c=>c[0]==='spawn').length,1);
});
test('recovery requires preflight and all exact existing sudo permissions before any service change',async()=>{
 const f=fixture();delete f.setup.recover;
 const calls=[];f.setup.preflight=async mode=>calls.push(['preflight',mode]);
 f.setup.run=async (command,args)=>{calls.push([command,args]);if(args.includes('pironman5-control.service'))throw Error('permission denied');return {stdout:''};};
 await assert.rejects(f.setup.recover([['start','pironman5.service'],['start','pironman5-control.service']]),/permission denied/);
 assert.deepEqual(calls[0],['preflight','update']);
 assert.ok(calls.slice(1).every(c=>c[1].includes('-l')));
 await assert.rejects(f.setup.recover([['restart','sshd.service']]),/Unzulässige/);
});
test('concurrent health checks are serialized and stopped adapter cannot begin another operation',async()=>{
 const f=fixture({marker:'',pkg:null});
 let finish; f.setup.install=async()=>{f.calls.push('install');await new Promise(r=>finish=r);};
 const pending=f.setup.evaluate();await new Promise(r=>setImmediate(r));await f.setup.evaluate();assert.deepEqual(f.calls,['install']);
 f.setup.stop();finish();await pending;await f.setup.evaluate();assert.deepEqual(f.calls,['install']);
});
