'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validatePlan,approved,checkHash}=require('../hardware/setup');
test('hardware command requires admin and explicit boolean confirmation',()=>{
 assert.equal(approved({from:'system.adapter.admin.0',message:{confirmed:true}}),true);
 assert.equal(approved({from:'system.adapter.javascript.0',message:{confirmed:true}}),false);
 assert.equal(approved({from:'system.adapter.admin.0',message:{confirmed:'true'}}),false);
});
test('refuse APT removal, critical packages and upgrades',()=>{
 validatePlan('Inst liblgpio-dev (0.2.2 Debian)');
 for(const plan of ['Remv x','Inst influxdb2 (2)','Inst nodejs (24)','Inst python3 [3.13] (3.14)'])assert.throws(()=>validatePlan(plan));
});
test('bundled package hash matches',()=>checkHash());
