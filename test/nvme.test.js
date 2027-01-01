'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const body=fs.readFileSync(require('node:path').join(__dirname,'../installer/debian/preflight.sh'),'utf8').split('# Other disks')[1].split('# Recognize only')[0].split('\n').slice(1).join('\n');
test('no global NVMe check; managed SD paths only',()=>{
 for(const source of ['/dev/mmcblk0p2','/dev/nvme0n1p2']){
  const r=spawnSync('bash',['-c',`set -euo pipefail; findmnt(){ echo "$SOURCE"; }; die(){ echo "$*" >&2; exit 1; }; ${body}`],{env:{...process.env,SOURCE:source},encoding:'utf8'});
  assert.equal(r.status,source==='/dev/mmcblk0p2'?0:1,r.stderr);
 }
 assert.doesNotMatch(body,/lsblk|sys\/class\/block/);
});
