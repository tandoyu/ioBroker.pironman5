'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Bridge,defs,schedulePayload,fanPayload}=require('../main');
const initial=()=>({config:{gpio_fan_mode:3,oled_enable:true,oled_brightness:30,oled_rotation:0,oled_sleep_timeout:0,oled_pages:['mix','disk'],rgb_enable:true,rgb_color:'#00ff00',rgb_brightness:50,rgb_speed:50,rgb_style:'solid'},sensors:{cpu:45.5,nvme:38.2,fan:1200,ram:12.5},schedule:{oled:{enabled:false,off:'22:00',on:'07:00',night:false,actual_enabled:true},rgb:{enabled:false,off:'23:00',on:'08:00',night:false,actual_enabled:true}},schedule_error:null,fan_curve:{level:0,live_available:true,stages:[50,60,67.5,75].map((temp,i)=>({temp,hyst:5,pwm:[29,49,69,98][i]}))}});
function adapter(){
 const states={},objects={},replies=[];
 return {namespace:'pironman5.0',states,objects,replies,sendTo(from,command,payload,callback){replies.push(payload);},log:{info(){},warn(){},error(){}},async setObjectNotExistsAsync(id,obj){objects[id]=obj;},async subscribeStatesAsync(){},async setStateChangedAsync(id,state){states[id]=state;}};
}
test('fan bounds and spacing',()=>{
 const d=initial();
 assert.deepEqual(fanPayload(d,0,45),{temps:[45000,60000,67500,75000]});
 assert.throws(()=>fanPayload(d,1,51));
 assert.throws(()=>fanPayload(d,0,51));
 assert.throws(()=>fanPayload(d,0,49.8));
 d.fan_curve.live_available=false;
 assert.throws(()=>fanPayload(d,0,45));
});
test('schedule preserves other channel; rejects equal enabled times',()=>{
 const d=initial();
 const p=schedulePayload(d,'oled','off','21:30');
 assert.deepEqual(p.schedule.rgb,{enabled:false,off:'23:00',on:'08:00'});
 assert.equal(p.schedule.oled.off,'21:30');
 d.schedule.oled.enabled=true;
 assert.throws(()=>schedulePayload(d,'oled','off','07:00'));
});
test('read all fields and write metadata',async()=>{
 const a=adapter(),b=new Bridge(a,async()=>initial());
 await b.start();await b.queue;
 assert.equal(Object.keys(defs).length,42);
 assert.equal(a.states['oled.actual_enabled'].val,true);
 assert.equal(a.states['oled.page'].val,'mix');
 assert.equal(a.objects['oled.page'].common.states.ips,'Netzwerk');
 assert.equal(a.states['rgb.color_preset'].val,'#00ff00');
 assert.equal(a.objects['rgb.color_preset'].common.states['#ff0000'],'Rot');
 assert.equal(a.states['fan.curve.stage4.pwm'].val,98);
 assert.equal(a.objects['fan.curve.stage1.temperature'].common.write,true);
 assert.equal(a.objects['fan.curve.stage1.pwm'].common.write,false);
 assert.equal(a.objects['rgb.schedule.on'].common.write,true);
 assert.equal(a.objects['rgb.schedule.night'].common.write,false);
 b.stop();
});
test('old API missing extensions does not break existing states',async()=>{
 const d=initial();delete d.schedule;delete d.fan_curve;delete d.schedule_error;
 const a=adapter(),b=new Bridge(a,async()=>d);
 await b.refresh();
 assert.equal(a.states['info.connection'].val,true);
 assert.equal(a.states['oled.brightness'].val,30);
 assert.equal(a.states['oled.schedule.enabled'].val,null);
 assert.equal(a.states['oled.schedule.enabled'].q,0x44);
});
test('real HTTP integration against simulator',async(t)=>{
 const port=process.env.MOCK_PORT;
 if(!port)return t.skip('requires running simulator');
 const req=async(path,data)=>{
  const res=await fetch('http://127.0.0.1:'+port+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json','X-Pironman-Control':'1'}:{},body:data?JSON.stringify(data):undefined});
  const d=await res.json();if(!res.ok)throw Error(d.error);return d;
 };
 const a=adapter(),b=new Bridge(a,req);
 await b.start();await b.queue;
 const write=async(id,val)=>{b.change(a.namespace+'.'+id,{val,ack:false});await b.queue;};
 try{
  await write('rgb.color_preset','#ff0000');assert.equal(a.states['rgb.color'].val,'#ff0000');
  await write('rgb.color','123456');assert.equal(a.states['rgb.color_preset'].val,'custom');
  await b.colorMessage({from:'system.adapter.admin.0',command:'rgbSetColor',message:{color:'#ABCDEF'},callback:{id:1}});
  assert.deepEqual(a.replies.at(-1),{result:'applied'});
  assert.equal(a.states['rgb.color'].val,'#abcdef');assert.equal(a.states['rgb.color_preset'].val,'custom');
  await b.colorMessage({from:'system.adapter.admin.0',command:'rgbSetColor',message:{color:'bad'},callback:{id:2}});assert.match(a.replies.at(-1).error,/Ungültige/);
  assert.equal(a.states['rgb.color'].val,'#abcdef');
  await b.colorMessage({from:'system.adapter.javascript.0',command:'rgbSetColor',message:{color:'#000000'},callback:{id:3}});assert.equal(a.states['rgb.color'].val,'#abcdef');
  await write('rgb.color_preset','#0000ff');assert.equal(a.states['rgb.color'].val,'#0000ff');
  await write('rgb.color_preset','custom');assert.equal(a.states['rgb.color'].val,'#0000ff');
  await write('oled.page','ips');assert.equal(a.states['oled.page'].val,'ips');assert.equal(a.states['oled.pages'].val,'["ips"]');
  await write('oled.pages','["disk","mix"]');assert.equal(a.states['oled.page'].val,'disk');
  await write('oled.brightness',80);assert.equal(a.states['oled.brightness'].val,80);
  await write('fan.curve.stage1.temperature',45);assert.equal(a.states['fan.curve.stage1.temperature'].val,45);
  await write('fan.curve.stage2.temperature',46);assert.equal(a.states['fan.curve.stage2.temperature'].val,60);assert.match(a.states['info.error'].val,/Abstand/);
  await write('oled.schedule.off','21:30');assert.equal(a.states['oled.schedule.off'].val,'21:30');
  await write('oled.schedule.enabled',true);assert.equal(a.states['oled.schedule.enabled'].val,true);
  await write('rgb.schedule.on','09:00');assert.equal(a.states['rgb.schedule.on'].val,'09:00');
  const data=await req('/api/status');assert.equal(data.schedule.oled.off,'21:30');assert.equal(data.schedule.rgb.on,'09:00');
  await req('/api/config',{rgb_enable:false});await b.refresh();assert.equal(a.states['rgb.enabled'].val,false);
  // The interval around current local time is always in the night window.
  const now=new Date();
  const hhmm=offset=>{const m=(now.getHours()*60+now.getMinutes()+offset+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};
  await write('oled.schedule.enabled',false);
  await write('oled.schedule.off',hhmm(-10));
  await write('oled.schedule.on',hhmm(10));
  await write('oled.schedule.enabled',true);
  assert.equal(a.states['oled.schedule.night'].val,true);
  assert.equal(a.states['oled.enabled'].val,true);
  assert.equal(a.states['oled.actual_enabled'].val,false);
  await write('oled.schedule.enabled',false);assert.equal(a.states['oled.actual_enabled'].val,true);
 }finally{b.stop();}
});

test('current picker color comes from API, not previous state or default, and does not write',async()=>{
 const a=adapter(), d=initial();let calls=[];
 d.config.rgb_color='#FF0000';
 const b=new Bridge(a,async(path,data)=>{calls.push([path,data]);return d;});
 const msg={from:'system.adapter.admin.0',command:'rgbGetColor',callback:{id:5}};
 await b.getColorMessage(msg);assert.equal(a.replies.at(-1),'#ff0000');
 d.config.rgb_color='#123456';await b.getColorMessage(msg);assert.equal(a.replies.at(-1),'#123456');
 assert.ok(calls.every(([path,data])=>path==='/api/status'&&!data));
 d.config.rgb_color='invalid';await b.getColorMessage(msg);assert.match(a.replies.at(-1).error,/nicht verfügbar/);
 const count=calls.length;await b.getColorMessage({...msg,from:'system.adapter.javascript.0'});assert.equal(calls.length,count);
});
test('admin UI loads current color and retains explicit hardware action without checkbox',()=>{
 const items=require('../admin/jsonConfig.json').items;
 assert.equal(items.rgbChoice,undefined);
 assert.equal(items.rgbApply,undefined);
 assert.equal(items.rgbPicker.type,'iframeSendTo');
 assert.equal(items.rgbPicker.command,'rgbPickerUrl');
 assert.equal(items.rgbActive.readOnly,true);
 assert.equal(items.rgbActive.control,'input');
 assert.equal(items.setupApproved,undefined);
 assert.equal(items.installHardware,undefined);
 assert.equal(items.hardwareStatus.oid,'info.setupStatus');
 assert.equal(items.hardwareStatus.readOnly,true);
 assert.equal(require('../package.json').pironmanHardwareVersion,'0.4.2');
});

test('picker URL uses only its own instance, not user input',()=>{
 const a=adapter(),b=new Bridge(a,async()=>initial());
 b.pickerUrlMessage({from:'system.adapter.admin.0',command:'rgbPickerUrl',message:{instance:'evil'},callback:{id:5}});
 assert.equal(a.replies.at(-1),'./adapter/pironman5/rgb-picker.html?instance=pironman5.0&v=0.3.8');
 b.pickerUrlMessage({from:'system.adapter.javascript.0',command:'rgbPickerUrl',callback:{id:6}});
 assert.equal(a.replies.length,1);
});
