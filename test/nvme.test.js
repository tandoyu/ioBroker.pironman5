'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=fs.readFileSync(path.join(__dirname,'../installer/debian/preflight.sh'),'utf8').split("<<'PY_NVME'")[1].split('\nPY_NVME')[0].split('\n').slice(1).join('\n');
const harness=script.split('if __name__ == "__main__":')[0]+'\ncheck_nvme(json.load(sys.stdin))';
const part=(name,mountpoints=[null],children=[])=>({name,type:'part',mountpoints,children});
const disk=(children=[],mountpoints=[null])=>({name:'/dev/nvme0n1',type:'disk',mountpoints,children});
function passes(devices){const r=spawnSync('python3',['-B','-c',harness],{input:JSON.stringify(devices),encoding:'utf8'});assert.equal(r.error,undefined);return r.status===0;}
test('SD and unused NVMe accepted',()=>{
 assert.equal(passes([{name:'/dev/mmcblk0',type:'disk',mountpoints:[null],children:[part('/dev/mmcblk0p2',['/'])]},disk([part('/dev/nvme0n1p1'),part('/dev/nvme0n1p2')])]),true);
 assert.equal(passes([]),true);
});
test('NVMe mounted, swap, or active mapper rejected',()=>{
 for(const devices of [
  [disk([part('/dev/nvme0n1p2',['/mnt/production'])])],
  [disk([part('/dev/nvme0n1p2',['[SWAP]'])])],
  [disk([],['/mnt/raw'])],
  [disk([part('/dev/nvme0n1p2',[null],[{name:'/dev/mapper/crypt',type:'crypt',mountpoints:[null]}])])],
  [disk([part('/dev/nvme0n1p2',null)])]
 ]) assert.equal(passes(devices),false);
});
