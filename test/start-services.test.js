'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=fs.readFileSync(path.join(__dirname,'../installer/debian/start-services.sh'),'utf8').split('\n').slice(1).join('\n');
function fixture(t,scenario,args=['1','0','0','0']){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pironman-start-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const result=path.join(dir,'result');
 const mock=`
 sleep(){ :; }
 runuser(){ [[ "$SCENARIO" != permissions ]]; }
 systemctl(){ echo "$*" >> "$CALLS"; case "$1" in show) printf 'MainPID=123\\nNRestarts=0\\n';; is-active) [[ "$SCENARIO" != crash ]];; esac; }
 curl(){ if [[ "$SCENARIO" = api ]]; then return 1; fi; echo '{"config":{},"sensors":{}}'; }
 `;
 const input=mock+script.replace('/var/lib/pironman5-hardware/start-result',result).replace('[[ ! -c /dev/i2c-1 || ! -c /dev/spidev0.0 ]]','[[ "$SCENARIO" = missing ]]');
 const calls=path.join(dir,'calls');
 const r=spawnSync('bash',['-c',input,'test',...args],{env:{...process.env,SCENARIO:scenario,CALLS:calls},encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);return {status:fs.readFileSync(result,'utf8').trim(),calls:fs.existsSync(calls)?fs.readFileSync(calls,'utf8'):''};
}
test('live startup restarts only changed unit, checks API and does not reboot',t=>{
 const r=fixture(t,'healthy');assert.equal(r.status,'ready-live');assert.match(r.calls,/restart pironman5.service/);assert.doesNotMatch(r.calls,/restart pironman5-control|reboot/);
});
test('differentiate missing interfaces, permissions, service crash and failed API',t=>{
 for(const scenario of ['missing','permissions','crash','api']){const r=fixture(t,scenario);assert.equal(r.status,scenario==='missing'?'ready-reboot':'ready-start-error',scenario);if(scenario==='missing'||scenario==='permissions')assert.equal(r.calls,'');}
});
