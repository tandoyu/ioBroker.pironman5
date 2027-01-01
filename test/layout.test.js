'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const tail=fs.readFileSync(path.join(__dirname,'../installer/debian/preflight.sh'),'utf8').split('# Recognize only our own layouts.')[1].split('\n').slice(1).join('\n');
function fixture(t,layout,unsafe){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pironman-layout-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=(p,v='')=>{const dest=root+p;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,v);};
 const dir=p=>fs.mkdirSync(root+p,{recursive:true});
 const link=(p,target)=>{fs.mkdirSync(path.dirname(root+p),{recursive:true});fs.symlinkSync(root+target,root+p);};
 file('/boot/firmware/overlays/sunfounder-pironman5.dtbo');
 file('/boot/firmware/config.txt',layout==='update'?'dtoverlay=sunfounder-pironman5\n':'');
 if(layout!=='fresh'){
  file('/var/lib/pironman5-hardware/status',layout==='update'?'ready-reboot\n':'failed\n');
  dir('/opt/pironman5/venv/bin');dir('/var/log/pironman5');
  file('/usr/bin/python3');fs.chmodSync(root+'/usr/bin/python3',0o755);
  link('/opt/pironman5/venv/bin/python3','/usr/bin/python3');
 }
 if(layout==='update'){
  for(const p of ['/opt/pironman5/config.json','/opt/pironman5/.variant','/opt/pironman5/.no_dashboard','/opt/pironman5-control/app.py','/opt/pironman5-control/index.html','/usr/local/lib/pironman5-fan-control/daemon.py','/etc/pironman5-control/network.conf','/etc/systemd/system/pironman5.service','/etc/systemd/system/pironman5-control.service','/etc/systemd/system/pironman5-fan-control.service','/etc/systemd/system/pironman5-fan-control.socket','/etc/sudoers.d/pironman5','/etc/modules-load.d/pironman5-local.conf'])file(p);
  link('/usr/local/bin/pironman5','/opt/pironman5/venv/bin/pironman5');
 }
 if(unsafe==='config')file('/opt/pironman5/config.json','{}');
 if(unsafe==='boot')file('/boot/firmware/config.txt','dtoverlay=sunfounder-pironman5\n');
 const stub=`
set -euo pipefail
die(){ echo "$*" >&2; exit 1; }
getent(){
 case "$2" in
 pironman5) [[ "$LAYOUT" != fresh ]] || return 2 ;;
 pironman-control) [[ "$LAYOUT" = update ]] || return 2 ;;
 esac
 if [[ "$1" = passwd ]]; then printf '%s:x:995:995::/:/usr/sbin/nologin\\n' "$2"; else printf '%s:x:995:\\n' "$2"; fi
}
stat(){ if [[ "$2" = %u ]]; then if [[ "$3" = */var/log/pironman5 ]]; then echo 995; else echo 0; fi; else command stat "$@"; fi; }
id(){ echo 995; }
find(){ if [[ "$UNSAFE" = venv ]]; then echo unsafe; fi; }
ss(){ :; }
`;
 const script=stub+tail.replace(/\/(?=(?:var|opt|etc|usr|boot)\/)/g,root+'/');
 return spawnSync('/bin/bash',['-c',script],{encoding:'utf8',env:{...process.env,LAYOUT:layout,UNSAFE:unsafe||''}});
}
test('preflight recognizes exact clean, early failure and managed update layouts',t=>{
 for(const layout of ['fresh','repair','update']){
  const r=fixture(t,layout);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout.trim(),layout);
 }
});
test('early repair refuses existing config, modified boot or unsafe Python environment',t=>{
 for(const unsafe of ['config','boot','venv']){
  const r=fixture(t,'repair',unsafe);
  assert.notEqual(r.status,0,unsafe);
 }
});
