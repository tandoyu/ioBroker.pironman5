'use strict';

const modes = {0:'Immer an',1:'Performance',2:'Kühl',3:'Ausgewogen',4:'Leise'};
const effects = {solid:'Dauerlicht',breathing:'Atmen',flow:'Lauflicht',flow_reverse:'Lauflicht rückwärts',rainbow:'Regenbogen',rainbow_reverse:'Regenbogen rückwärts',hue_cycle:'Farbwechsel'};
const pageLabels = {mix:'Übersicht',performance:'Leistung',ips:'Netzwerk',disk:'Datenträger'};
const pages = Object.keys(pageLabels);
const integer = (min,max) => v => Number.isInteger(v) && v >= min && v <= max;
const pct = integer(0,100);
const bool = v => typeof v === 'boolean';
const text = v => typeof v === 'string';
const color = v => text(v) && /^#[0-9a-f]{6}$/i.test(v);
const normalizeColor = v => text(v)&&/^[0-9a-f]{6}$/i.test(v)?'#'+v:v;
const colorPresets = {'#ff0000':'Rot','#ff8000':'Orange','#ffff00':'Gelb','#00ff00':'Grün','#00ffff':'Türkis','#0000ff':'Blau','#8000ff':'Violett','#ff1493':'Pink','#ffffff':'Weiß'};
const colorPreset = v => color(v)?(Object.hasOwn(colorPresets,v.toLowerCase())?v.toLowerCase():'custom'):null;
const sameColor = (a,b) => color(a)&&color(b)&&a.toLowerCase()===b.toLowerCase();
const validPages = v => Array.isArray(v) && v.length > 0 && v.length <= 4 && v.every(x=>pages.includes(x)) && new Set(v).size===v.length;
const defs = {
  'cpu.temperature': {sensor:'cpu',name:'CPU-Temperatur',type:'number',role:'value.temperature',unit:'°C'},
  'nvme.temperature': {sensor:'nvme',name:'NVMe-Temperatur',type:'number',role:'value.temperature',unit:'°C'},
  'cpu.fan_rpm': {sensor:'fan',name:'CPU-Lüfterdrehzahl',type:'number',role:'value',unit:'U/min'},
  'ram.usage': {sensor:'ram',name:'RAM belegt',type:'number',role:'value',unit:'%',min:0,max:100},
  'fan.mode': {key:'gpio_fan_mode',name:'Gehäuselüftermodus',type:'number',role:'level.mode',min:0,max:4,states:modes,valid:integer(0,4)},
  'oled.enabled': {key:'oled_enable',name:'OLED eingeschaltet',type:'boolean',role:'switch',valid:bool},
  'oled.brightness': {key:'oled_brightness',name:'OLED-Helligkeit',type:'number',role:'level.dimmer',unit:'%',min:0,max:100,valid:pct},
  'oled.rotation': {key:'oled_rotation',name:'OLED-Ausrichtung',type:'number',role:'level',unit:'°',states:{0:'Normal',180:'Gedreht'},valid:v=>v===0||v===180},
  'oled.sleep_timeout': {key:'oled_sleep_timeout',name:'OLED-Abschaltzeit (0 = immer an)',type:'number',role:'level.timer',unit:'s',min:0,max:3600,valid:integer(0,3600)},
  'oled.page': {name:'OLED-Anzeigeseite (erste Seite)',type:'string',role:'level.mode',states:pageLabels,valid:v=>text(v)&&pages.includes(v),singlePage:true,get:data=>data.config.oled_pages?.[0]},
  'oled.pages': {key:'oled_pages',name:'OLED-Seiten (JSON-Liste)',type:'string',role:'json',valid:validPages,encode:JSON.stringify,decode:JSON.parse},
  'rgb.enabled': {key:'rgb_enable',name:'RGB eingeschaltet',type:'boolean',role:'switch',valid:bool},
  'rgb.color': {key:'rgb_color',name:'RGB-Farbe',type:'string',role:'level.color.rgb',valid:color,decode:normalizeColor},
  'rgb.color_preset': {name:'RGB-Standardfarbe',type:'string',role:'level.mode',states:{...colorPresets,custom:'Individuell (Farbwähler in Einstellungen)'},valid:v=>v==='custom'||Object.hasOwn(colorPresets,v),preset:true,get:data=>colorPreset(data.config.rgb_color)},
  'rgb.brightness': {key:'rgb_brightness',name:'RGB-Helligkeit',type:'number',role:'level.dimmer',unit:'%',min:0,max:100,valid:pct},
  'rgb.speed': {key:'rgb_speed',name:'RGB-Geschwindigkeit',type:'number',role:'level',unit:'%',min:0,max:100,valid:pct},
  'rgb.effect': {key:'rgb_style',name:'RGB-Effekt',type:'string',role:'level.mode',states:effects,valid:v=>text(v)&&Object.hasOwn(effects,v)}
};
const timeOfDay = v => text(v) && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);
const limits = [50,60,67.5,75];
const fanTemp = (v,i) => typeof v==='number' && Number.isFinite(v) && v>=30 && v<=limits[i] && Number.isInteger(v*2);
const writable = d => !!(d?.key || d?.preset || d?.singlePage || d?.scheduleWrite || d?.fanWrite!==undefined);
for(const channel of ['oled','rgb']){
  const name=channel.toUpperCase();
  defs[channel+'.actual_enabled']={name:name+' tatsächlich eingeschaltet',type:'boolean',role:'indicator',path:['schedule',channel,'actual_enabled'],valid:bool};
  for(const [field,label,type,role,valid] of [
    ['enabled','Zeitsteuerung aktiv','boolean','switch',bool],
    ['off','Ausschaltzeit','string','text',timeOfDay],
    ['on','Einschaltzeit','string','text',timeOfDay],
    ['night','Nachtphase aktiv','boolean','indicator',bool]
  ]) defs[channel+'.schedule.'+field]={name:label,type,role,valid,path:['schedule',channel,field],...(field==='night'?{}:{scheduleWrite:[channel,field]})};
}
defs['info.schedule_error']={name:'Fehler der Zeitsteuerung',type:'string',role:'text',get:data=>('schedule_error' in data ? data.schedule_error??'':null),valid:text};
defs['fan.curve.live_available']={name:'Live-Einstellung verfügbar',type:'boolean',role:'indicator',path:['fan_curve','live_available'],valid:bool};
defs['fan.curve.level']={name:'Aktive CPU-Lüfterstufe',type:'number',role:'value',min:0,max:4,path:['fan_curve','level'],valid:integer(0,4)};
for(let i=0;i<4;i++){
  const id='fan.curve.stage'+(i+1)+'.';
  defs[id+'temperature']={name:'Starttemperatur',type:'number',role:'level.temperature',unit:'°C',min:30,max:limits[i],step:0.5,valid:v=>fanTemp(v,i),path:['fan_curve','stages',i,'temp'],fanWrite:i};
  defs[id+'hysteresis']={name:'Hysterese',type:'number',role:'value',unit:'°C',valid:v=>typeof v==='number'&&Number.isFinite(v),path:['fan_curve','stages',i,'hyst']};
  defs[id+'pwm']={name:'PWM',type:'number',role:'value',unit:'%',min:0,max:100,valid:pct,path:['fan_curve','stages',i,'pwm']};
}
function readValue(data,d){
  if(d.key)return data.config[d.key];
  if(d.sensor)return data.sensors[d.sensor];
  if(d.get)return d.get(data);
  return d.path?.reduce((v,k)=>v?.[k],data);
}
function schedulePayload(data,channel,field,value){
  const schedule={};
  for(const c of ['oled','rgb']){
    const s=data.schedule?.[c];
    if(!s||!bool(s.enabled)||!timeOfDay(s.off)||!timeOfDay(s.on))throw Error('Zeitsteuerung nicht verfügbar');
    schedule[c]={enabled:s.enabled,off:s.off,on:s.on};
  }
  schedule[channel][field]=value;
  if(Object.values(schedule).some(s=>s.enabled&&s.off===s.on))throw Error('Ein- und Ausschaltzeit müssen verschieden sein');
  return {config:{},schedule};
}
function fanPayload(data,index,value){
  const curve=data.fan_curve;
  if(!curve?.live_available||curve.stages?.length!==4)throw Error('Live-Lüfterkurve nicht verfügbar');
  const temps=curve.stages.map(s=>s.temp);
  temps[index]=value;
  if(!temps.every(fanTemp)||temps.some((t,i)=>i>0&&t-temps[i-1]<2))throw Error('Lüfterkurve: mindestens 2 °C Abstand und zulässige Grenzwerte beachten');
  return {temps:temps.map(v=>Math.round(v*1000))};
}
function validateWrite(id,value) {
  const d=defs[id];
  if (!d || !d.key) throw Error('Nicht schreibbarer Datenpunkt');
  const v=d.decode?d.decode(value):value;
  if (!d.valid(v)) throw Error('Ungültiger Wert für '+id);
  return {[d.key]:v};
}
class Bridge {
  constructor(adapter, request) {
    this.a=adapter;this.request=request;this.queue=Promise.resolve();this.stopping=false;this.timer=null;this.pollQueued=false;this.online=null;
  }
  async start() {
    const channels={info:'Status',cpu:'CPU',nvme:'NVMe-SSD',ram:'Arbeitsspeicher',fan:'Gehäuselüfter',oled:'OLED-Display',rgb:'RGB-Beleuchtung','oled.schedule':'OLED-Zeitsteuerung','rgb.schedule':'RGB-Zeitsteuerung','fan.curve':'CPU-Lüfterkurve'};
    for(let i=1;i<=4;i++)channels['fan.curve.stage'+i]='Stufe '+i;
    for(const [id,name] of Object.entries(channels)) await this.a.setObjectNotExistsAsync(id,{type:'channel',common:{name},native:{}});
    for(const [id,d] of Object.entries(defs)){
      const {name,type,role,unit,min,max,states,step}=d;
      const common={name,type,role,read:true,write:writable(d)};
      for(const [k,v] of Object.entries({unit,min,max,states,step})) if(v!==undefined) common[k]=v;
      await this.a.setObjectNotExistsAsync(id,{type:'state',common,native:{}});
      if(writable(d)) await this.a.subscribeStatesAsync(id);
    }
    await this.a.setObjectNotExistsAsync('info.connection',{type:'state',common:{name:'Verbindung zur lokalen API',type:'boolean',role:'indicator.connected',read:true,write:false,def:false},native:{}});
    await this.a.setObjectNotExistsAsync('info.error',{type:'state',common:{name:'Letzter Fehler',type:'string',role:'text',read:true,write:false,def:''},native:{}});
    await this.state('info.connection',false);
    this.poll();
    this.timer=setInterval(()=>this.poll(),5000);
  }
  async state(id,val,q=0){if(!this.stopping)await this.a.setStateChangedAsync(id,{val,ack:true,q});}
  enqueue(fn) {
    this.queue=this.queue.then(async()=>{if(!this.stopping)await fn();}).catch(e=>{if(!this.stopping)this.a.log.error(String(e.message||e));});
    return this.queue;
  }
  async status(ok,error='') {
    await this.state('info.connection',ok);
    await this.state('info.error',error);
    if(this.online!==ok){if(ok)this.a.log.info('Pironman5-API verbunden');else this.a.log.warn('Pironman5-API nicht erreichbar: '+error);this.online=ok;}
  }
  async sync(data) {
    if(!data || !data.config || !data.sensors)throw Error('Ungültige API-Antwort');
    for(const [id,d] of Object.entries(defs)){
      const raw=readValue(data,d);
      // Preserve readable live temperatures even if outside our safe WRITE range.
      const check=d.fanWrite!==undefined ? v=>typeof v==='number'&&Number.isFinite(v) : d.valid??(v=>typeof v==='number'&&Number.isFinite(v));
      const valid=raw!==null&&raw!==undefined&&check(raw);
      await this.state(id,valid?(d.encode?d.encode(raw):raw):null,valid?0:0x44);
    }
    await this.status(true);
  }
  async refresh(){
    try{await this.sync(await this.request('/api/status'));}
    catch(e){for(const id of Object.keys(defs))await this.state(id,null,0x44);await this.status(false,String(e.message||e));}
  }
  poll(){
    if(this.pollQueued||this.stopping)return;
    this.pollQueued=true;
    this.enqueue(async()=>{try{await this.refresh();}finally{this.pollQueued=false;}});
  }
  change(id,state){
    if(!state||state.ack||this.stopping||!id.startsWith(this.a.namespace+'.'))return;
    id=id.slice(this.a.namespace.length+1);
    const d=defs[id];
    if(!writable(d))return;
    return this.enqueue(async()=>{
      try{
        if(this.online!==true)throw Error('API nicht verbunden');
        const value=d.decode?d.decode(state.val):state.val;
        if(!d.valid(value))throw Error('Ungültiger Wert für '+id);
        if(d.preset){
          if(value==='custom')throw Error('Individuelle Farbe bitte über den Farbwähler in den Instanzeinstellungen auswählen.');
          await this.request('/api/config',{rgb_color:value});
        }else if(d.singlePage)await this.request('/api/config',{oled_pages:[value]});
        else if(d.key)await this.request('/api/config',validateWrite(id,state.val));
        else {
          // The existing dashboard accepts full plans / full curves. Read fresh values first.
          const fresh=await this.request('/api/status');
          if(d.scheduleWrite)await this.request('/api/settings',schedulePayload(fresh,...d.scheduleWrite,value));
          else await this.request('/api/fan-curve',fanPayload(fresh,d.fanWrite,value));
        }
        const actual=await this.request('/api/status');
        await this.sync(actual);
        if((d.singlePage&&JSON.stringify(actual.config.oled_pages)!==JSON.stringify([value]))||(d.key==='rgb_color'?!sameColor(readValue(actual,d),value):JSON.stringify(readValue(actual,d))!==JSON.stringify(value)))throw Error('Wert wurde von API nicht bestätigt');
      }catch(e){
        const msg=String(e.message||e);
        this.a.log.warn('Änderung '+id+' nicht bestätigt: '+msg);
        await this.refresh();
        await this.state('info.error',msg);
      }
    });
  }
  pickerUrlMessage(obj){
    if(!obj?.callback||!(/^(?:system\.adapter\.)?admin\.\d+$/.test(obj.from||'')))return;
    if(!/^pironman5\.\d+$/.test(this.a.namespace))return;
    this.a.sendTo(obj.from,obj.command,'./adapter/pironman5/rgb-picker.html?instance='+encodeURIComponent(this.a.namespace)+'&v=0.3.8',obj.callback);
  }
  getColorMessage(obj){
    if(!obj?.callback||!(/^(?:system\.adapter\.)?admin\.\d+$/.test(obj.from||'')))return;
    const reply=payload=>this.a.sendTo(obj.from,obj.command,payload,obj.callback);
    if(this.stopping)return reply({error:'Adapter wird beendet.'});
    return this.enqueue(async()=>{
      try{
        const actual=await this.request('/api/status');
        const value=normalizeColor(actual?.config?.rgb_color);
        if(!color(value))throw Error('RGB-Farbe nicht verfügbar');
        await this.sync(actual);
        reply(value.toLowerCase());
      }catch(e){reply({error:String(e.message||e)});}
    });
  }
  colorMessage(obj){
    if(!obj?.callback||!(/^(?:system\.adapter\.)?admin\.\d+$/.test(obj.from||'')))return;
    const reply=payload=>this.a.sendTo(obj.from,obj.command,payload,obj.callback);
    const value=normalizeColor(obj.message?.color);
    if(!color(value))return reply({error:'Ungültige RGB-Farbe.'});
    if(this.stopping)return reply({error:'Adapter wird beendet.'});
    return this.enqueue(async()=>{
      try{
        if(this.online!==true)throw Error('API nicht verbunden');
        await this.request('/api/config',{rgb_color:value.toLowerCase()});
        const actual=await this.request('/api/status');
        await this.sync(actual);
        if(!sameColor(actual.config.rgb_color,value))throw Error('Farbe wurde von API nicht bestätigt');
        reply({result:'applied'});
      }catch(e){const msg=String(e.message||e);await this.refresh();await this.state('info.error',msg);reply({error:msg});}
    });
  }
  stop(){this.stopping=true;clearInterval(this.timer);}
}
async function request(path,data){
  const res=await fetch('http://127.0.0.1:8095'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json','X-Pironman-Control':'1'}:{},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(8000),redirect:'error'});
  const answer=await res.json();
  if(!res.ok)throw Error(answer.error||'HTTP '+res.status);
  return answer;
}
function startAdapter(options={}){
  const utils=require('@iobroker/adapter-core');
  let bridge,setup,unloading=false;
  const adapter=new utils.Adapter({...options,name:'pironman5',
    ready:()=>{bridge=new Bridge(adapter,request);bridge.start().then(()=>{if(unloading)return;setup=new (require('./hardware/setup').HardwareSetup)(adapter);return setup.start();}).catch(e=>adapter.log.error('Start fehlgeschlagen: '+e.message));},
    message:obj=>obj?.command==='rgbPickerUrl'?bridge?.pickerUrlMessage(obj):obj?.command==='rgbSetColor'?bridge?.colorMessage(obj):obj?.command==='rgbGetColor'?bridge?.getColorMessage(obj):setup?.message(obj),
    stateChange:(id,state)=>bridge?.change(id,state),
    unload:callback=>{unloading=true;bridge?.stop();setup?.stop();callback();}
  });
  return adapter;
}
if(require.main===module)startAdapter();
else module.exports=startAdapter;
module.exports.Bridge=Bridge;module.exports.validateWrite=validateWrite;module.exports.defs=defs;module.exports.schedulePayload=schedulePayload;module.exports.fanPayload=fanPayload;
