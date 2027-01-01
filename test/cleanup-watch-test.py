import importlib.util
import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace
def load(name):
    p=Path(__file__).resolve().parents[1]/'installer/debian'/(name+'.py')
    spec=importlib.util.spec_from_file_location(name,p)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return mod
w=load('cleanup-watch')
b=load('cleanup-boot')
class Tests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.pkg=self.root/'node_modules'/w.NAME
        self.pkg.parent.mkdir()
        self.host_id='system.host.test'
        self.oid=self.host_id+'.adapter.pironman5'
        self.present=False
        self.healthy=True
        self.manifest({})
    def manifest(self, dep):
        (self.root/'package.json').write_text(json.dumps({'dependencies':dep}))
    def command(self,args):
        oid=args[-1]
        if not self.healthy:
            return SimpleNamespace(returncode=1,stdout='Database unavailable')
        if oid==self.host_id or self.present:
            return SimpleNamespace(returncode=0,stdout=json.dumps({'_id':oid,'type':'host' if oid==self.host_id else 'adapter'}))
        return SimpleNamespace(returncode=1,stdout=f'The object {oid} was not found!')
    def obs(self):
        return w.observe('test',self.root,self.command)
    def test_removed(self):
        self.assertEqual(self.obs(),'removed')
    def test_present(self):
        self.present=True;self.pkg.mkdir()
        (self.pkg/'package.json').write_text(json.dumps({'name':w.NAME}))
        self.assertEqual(self.obs(),'present')
    def test_do_not_remove_during_update_or_instance_delete(self):
        self.present=True
        self.assertEqual(self.obs(),'unknown')
        self.present=False;self.manifest({w.NAME:'1'})
        self.assertEqual(self.obs(),'unknown')
        self.manifest({});self.pkg.mkdir()
        self.assertEqual(self.obs(),'unknown')
    def test_db_failure(self):
        self.healthy=False
        self.assertEqual(self.obs(),'unknown')
    def test_invalid_missing(self):
        self.assertEqual(w.object_result(SimpleNamespace(returncode=1,stdout='not found'),self.oid),'unknown')
    def test_confirmation(self):
        def step(p,s,t,boot='a'):
            return w.advance(p,s,'test',boot,t)
        p,ready=step({},'removed',0);self.assertFalse(ready)
        p,ready=step(p,'removed',500);self.assertFalse(ready)
        p,ready=step(p,'present',501);self.assertTrue(p['armed'])
        p,ready=step(p,'removed',510);self.assertFalse(ready)
        p,ready=step(p,'removed',511);self.assertFalse(ready)
        p,ready=step(p,'removed',512);self.assertTrue(ready)
        p,ready=step(p,'removed',513,'b');self.assertFalse(ready)
        p,ready=step(p,'unknown',700,'b');self.assertFalse(ready)
        self.assertEqual(p['count'],0)
        p['failed']=True;p,ready=step(p,'removed',900,'b')
        self.assertFalse(ready);self.assertEqual(p['count'],0)
        p,ready=step(p,'present',901,'b');self.assertFalse(p['failed'])
    def test_fast_confirmation_loop(self):
        clock=[100]
        def sleep(delay): clock[0]+=delay
        original={'host':'test','boot':'a','armed':True,'failed':False,'count':0,'since':None}
        with patch.object(w,'observe',side_effect=['unknown','removed','removed','removed']) as obs, patch.object(w,'save'), patch.object(w.time,'time',side_effect=lambda:clock[0]), patch.object(w.time,'monotonic',side_effect=lambda:clock[0]), patch.object(w.time,'sleep',side_effect=sleep):
            state,ready=w.confirm(original,'test','a',self.root)
        self.assertTrue(ready)
        self.assertEqual(obs.call_count,4)
        self.assertEqual(clock[0],103)
        self.assertEqual(state['count'],3)

    def test_reinstall_interrupts_fast_confirmation(self):
        clock=[100]
        def sleep(delay): clock[0]+=delay
        original={'host':'test','boot':'a','armed':True,'failed':False,'count':0,'since':None}
        with patch.object(w,'observe',side_effect=['removed','present']) as obs, patch.object(w,'save'), patch.object(w.time,'time',side_effect=lambda:clock[0]), patch.object(w.time,'monotonic',side_effect=lambda:clock[0]), patch.object(w.time,'sleep',side_effect=sleep):
            state,ready=w.confirm(original,'test','a',self.root)
        self.assertFalse(ready)
        self.assertEqual(state['count'],0)
        self.assertEqual(obs.call_count,2)

    def test_plan(self):
        for out,valid in [('Purg '+w.PACKAGE+' [0.4.2]',True),('Purg '+w.PACKAGE+' [0.4.2]\nRemv unrelated [3]',False),('Conf unrelated (3)',False),('',False)]:
            self.assertEqual(w.safe_plan(SimpleNamespace(returncode=0,stdout=out)),valid)
    def test_boot(self):
        orig=b'other=true\n';after=b'dtparam=i2c_arm=on\n'
        self.assertEqual(b.remove_owned_block(orig+b.BLOCK),orig)
        self.assertEqual(b.remove_owned_block(orig+b.BLOCK+after),orig+b'\n[all]\n'+after)
        for data in [orig,orig+b.BLOCK+b.BLOCK]:
            with self.assertRaises(ValueError): b.remove_owned_block(data)
if __name__=='__main__':unittest.main()
