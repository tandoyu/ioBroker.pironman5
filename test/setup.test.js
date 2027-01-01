'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validatePlan,approved,checkHash,modeFor}=require('../hardware/setup');
test('hardware command requires admin and explicit boolean confirmation',()=>{
 assert.equal(approved({from:'system.adapter.admin.0',message:{confirmed:true}}),true);
 assert.equal(approved({from:'system.adapter.javascript.0',message:{confirmed:true}}),false);
 assert.equal(approved({from:'system.adapter.admin.0',message:{confirmed:'true'}}),false);
});
test('refuse APT removal, critical packages and upgrades',()=>{
 validatePlan('Inst liblgpio-dev (0.2.2 Debian)');
 for(const plan of ['Remv x','Inst influxdb2 (2)','Inst nodejs (24)','Inst python3 [3.13] (3.14)'])assert.throws(()=>validatePlan(plan));
});
test('bundled package hash matches and adapter-only update retains hardware target',()=>{checkHash();assert.equal(require('../package.json').pironmanHardwareVersion,'0.3.5');});

test('recognize supported fresh, repair, update, no-op and blocked package states',()=>{
 const pkg=(version,status='install ok installed')=>({version,status});
 assert.equal(modeFor('',null),'fresh');
 assert.equal(modeFor('failed',pkg('0.3.2','install ok half-configured')),'repair');
 assert.equal(modeFor('failed',pkg('0.3.4','install ok half-configured')),'repair');
 assert.equal(modeFor('ready-reboot',pkg('0.3.3')),'update');
 assert.equal(modeFor('ready-reboot',pkg('0.3.4')),'update');
 for(const marker of ['ready-reboot','ready-live','ready-start-error'])assert.equal(modeFor(marker,pkg('0.3.5')),'current');
 for(const args of [['installing',pkg('0.3.2','install ok half-configured')],['failed',null],['ready-reboot',pkg('0.4.0')],['failed',pkg('0.3.2')],['',pkg('0.3.3')]])assert.equal(modeFor(...args),'blocked');
});
test('allow only own hardware update and reject unrelated pending configuration',()=>{
 const plan='Inst pironman5-control-hardware [0.3.4] (0.3.5 local-deb [arm64])\nConf pironman5-control-hardware (0.3.5 local-deb [arm64])';
 validatePlan(plan,'repair');
 validatePlan(plan,'update');
 assert.throws(()=>validatePlan(plan,'fresh'));
 assert.throws(()=>validatePlan(plan.replace('(0.3.5','(0.3.6'),'repair'));
 assert.throws(()=>validatePlan(plan+'\nConf unrelated-package (1 Debian)','repair'));
 assert.throws(()=>validatePlan(plan+'\nInst python3 [3.13] (3.14 Debian)','repair'));
});
