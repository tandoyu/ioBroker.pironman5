'use strict';
const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
test('host-local cleanup guard, APT plan and boot block unit tests',()=>{
 execFileSync('python3',['-B',path.join(__dirname,'cleanup-watch-test.py')],{stdio:'pipe'});
});
