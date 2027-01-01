'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mount}=require('../admin/rgb-picker');
function fixture(){
 const elements=Object.fromEntries(['hex','swatch','apply','status'].map(name=>[name,{value:'',disabled:true,textContent:'',events:{},addEventListener(e,fn){this.events[e]=fn;}}]));
 const events={},writes=[];
 const states={
  'pironman5.0.rgb.color':{val:'#00ff00',ack:true},
  'pironman5.0.info.connection':{val:true,ack:true},
  'system.adapter.pironman5.0.alive':{val:true,ack:true}
 };
 const socket={connected:true,on(event,fn){events[event]=fn;},emit(command,...args){
  if(command==='authenticate')args[0](true,false);
  else if(command==='getState')args[1](null,states[args[0]]);
  else if(command==='sendTo'){
   writes.push(args.slice(0,3));states['pironman5.0.rgb.color']={val:args[2].color,ack:true};args[3]({result:'applied'});
  }else throw Error(command);
 },disconnect(){}};
 const doc={getElementById:name=>elements[name]};
 const win={setTimeout,clearTimeout,setInterval,clearInterval};
 const c=mount(doc,socket,'pironman5.0',win);
 return {c,e:elements,states,writes,events};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('picker auto-loads, tracks confirmed external change, preserves draft, writes only on Apply',async()=>{
 const {c,e,states,writes}=fixture();
 try{
  await tick();assert.equal(e.hex.value,'#00ff00');assert.equal(e.swatch.value,'#00ff00');assert.equal(e.apply.disabled,true);assert.equal(writes.length,0);
  e.hex.value='#aabbcc';e.hex.events.input();await c.read();assert.equal(e.hex.value,'#aabbcc');assert.equal(e.apply.disabled,false);
  states['pironman5.0.rgb.color']={val:'#ff0000',ack:true};await c.read();assert.equal(e.hex.value,'#ff0000');assert.equal(e.swatch.value,'#ff0000');assert.equal(writes.length,0);
  e.swatch.value='#123456';e.swatch.events.input();assert.equal(e.hex.value,'#123456');assert.equal(writes.length,0);
  e.apply.events.click();await tick();assert.deepEqual(writes,[['pironman5.0','rgbSetColor',{color:'#123456'}]]);assert.equal(e.apply.disabled,true);
 }finally{c.stop();}
});
test('unconfirmed and disconnected state disables writes; reconnect loads current color',async()=>{
 const {c,e,states,writes,events}=fixture();
 try{
  await tick();states['pironman5.0.rgb.color']={val:'#111111',ack:false};await c.read();assert.equal(e.hex.disabled,true);assert.equal(e.hex.value,'#00ff00');
  e.apply.events.click();assert.equal(writes.length,0);
  states['pironman5.0.rgb.color']={val:'#222222',ack:true};await c.read();assert.equal(e.hex.value,'#222222');
  events.disconnect();assert.equal(e.apply.disabled,true);states['pironman5.0.rgb.color']={val:'#444444',ack:true};
  events.connect();await tick();assert.equal(e.hex.value,'#444444');assert.equal(e.hex.disabled,false);
  states['pironman5.0.info.connection']={val:false,ack:true};await c.read();assert.equal(e.hex.disabled,true);
 }finally{c.stop();}
});
