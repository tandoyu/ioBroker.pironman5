'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
test('Python checks tolerate unrelated baseline conflicts but reject new or relevant conflicts',()=>{
 const script=`
import runpy
from unittest.mock import patch
from subprocess import CompletedProcess
m=runpy.run_path("installer/debian/python-check.py")
old="types-flask-cors 5.0 requires flask, which is not installed."
new="pironman5 1.4.4 requires psutil, which is not installed."
with patch("subprocess.run",return_value=CompletedProcess([],1,old+"\\n","")):
 assert m["diagnostics"]()=={old}
with patch("subprocess.run",return_value=CompletedProcess([],0,"No broken requirements found.\\n","")):
 assert m["diagnostics"]()==set()
m["verify"]({old},{old},{"pironman5"})
m["verify"]({old},set(),{"pironman5"})
for before,after,names in [({old},{old,new},{"pironman5"}),({old},{old},{"types-flask-cors"})]:
 try: m["verify"](before,after,names)
 except RuntimeError: pass
 else: raise AssertionError("conflict accepted")
with patch("subprocess.run",return_value=CompletedProcess([],1,"Unexpected output","")):
 try: m["diagnostics"]()
 except RuntimeError: pass
 else: raise AssertionError("unexpected failure accepted")
`;
 const r=spawnSync('python3',['-B','-c',script],{encoding:'utf8'});
 assert.equal(r.status,0,r.stdout+r.stderr);
});
