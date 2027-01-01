/* GPL-2.0-only. Same-origin ioBroker Admin connection; no credentials stored. */
'use strict';
(function(){
  const valid=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
  function mount(doc, socket, instance, win){
    const hex=doc.getElementById('hex'), swatch=doc.getElementById('swatch'), apply=doc.getElementById('apply'), status=doc.getElementById('status');
    const id=instance+'.rgb.color';
    let actual=null, online=false, pending=false, authorized=false, alive=true, epoch=0, reading=false, revision=0, stopped=false;
    const show=message=>{status.textContent=message||'';};
    function render(){
      hex.disabled=swatch.disabled=!online||pending;
      apply.disabled=!online||pending||!valid(hex.value)||hex.value.toLowerCase()===actual;
      if(valid(hex.value))swatch.value=hex.value.toLowerCase();
    }
    function update(color,connected){
      online=connected&&valid(color);
      if(online){
        color=color.toLowerCase();
        if(actual!==color){actual=color;hex.value=color;}
        if(!pending)show('');
      }else if(!pending)show('Hardware-API nicht verbunden.');
      render();
    }
    function get(oid){
      return new Promise((resolve,reject)=>{
        const timeout=win.setTimeout(()=>reject(Error('Zeitüberschreitung')),3000);
        socket.emit('getState',oid,(err,state)=>{win.clearTimeout(timeout);if(err)reject(Error(String(err)));else resolve(state);});
      });
    }
    function confirmed(state){return state&&state.ack===true&&(!state.q||state.q===0);}
    async function read(){
      if(stopped||!authorized||reading)return;
      reading=true;const e=epoch, r=revision;
      try{
        const [c,link,run]=await Promise.all([get(id),get(instance+'.info.connection'),get('system.adapter.'+instance+'.alive')]);
        if(e!==epoch||stopped||r!==revision)return;
        alive=!!(confirmed(run)&&run.val===true);
        update(confirmed(c)?c.val:null,alive&&confirmed(link)&&link.val===true);
      }catch(err){
        if(e===epoch&&!stopped){online=false;show('Farbe nicht verfügbar: '+err.message);render();}
      }finally{if(e===epoch)reading=false;}
    }
    function disconnect(message){
      epoch++;revision++;authorized=false;reading=false;online=false;pending=false;actual=null;show(message||'Verbindung zu ioBroker unterbrochen.');render();
    }
    function connect(){
      disconnect('Aktuelle Farbe wird geladen …');
      const e=epoch;
      const timer=win.setTimeout(()=>{if(e===epoch&&!authorized)show('Keine autorisierte Admin-Verbindung.');},5000);
      socket.emit('authenticate',(ok,authUsed)=>{
        win.clearTimeout(timer);if(e!==epoch||stopped)return;
        if(!ok){show('Keine autorisierte Admin-Verbindung.');return;}
        authorized=true;read();
      });
    }
    socket.on('connect',connect);
    socket.on('disconnect',()=>disconnect());
    socket.on('connect_error',()=>disconnect('Admin-Verbindung nicht verfügbar.'));
    socket.on('reauthenticate',()=>disconnect('Admin-Anmeldung erforderlich.'));
    hex.addEventListener('input',render);
    swatch.addEventListener('input',()=>{hex.value=swatch.value;render();});
    apply.addEventListener('click',()=>{
      if(apply.disabled||!online||!valid(hex.value))return;
      const value=hex.value.toLowerCase(), e=epoch;pending=true;revision++;render();show('Farbe wird übernommen …');
      let done=false;
      const finish=message=>{
        if(done)return;done=true;win.clearTimeout(timer);
        if(e!==epoch||stopped)return;
        pending=false;show(message||'');render();read();
      };
      const timer=win.setTimeout(()=>finish('Keine Bestätigung erhalten.'),30000);
      socket.emit('sendTo',instance,'rgbSetColor',{color:value},result=>{
        if(result?.result==='applied')finish('');
        else finish('Farbe nicht übernommen: '+String(result?.error||'Keine Bestätigung.'));
      });
    });
    const timer=win.setInterval(read,1000);
    if(socket.connected)connect();
    render();
    return {read,stop(){stopped=true;epoch++;win.clearInterval(timer);socket.disconnect();}};
  }
  if(typeof module==='object'&&module.exports){module.exports={mount};return;}
  const instance=new URLSearchParams(location.search).get('instance');
  if(!/^pironman5\.\d+$/.test(instance||'')||!window.io){
    document.getElementById('status').textContent='Admin-Verbindung nicht verfügbar.';return;
  }
  const socket=window.io.connect(location.origin);
  const controller=mount(document,socket,instance,window);
  window.addEventListener('pagehide',()=>controller.stop(),{once:true});
})();
