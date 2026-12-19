(()=>{
/**
 * VC247 2.3.0 by sy — Endcord only.
 * Fix: gateway sock often expects OBJECT not pre-stringified JSON (string was
 * silently dropped while send() still "succeeded"). Object-first multi-path.
 * Guild ID optional — auto from ChannelStore; null for DM/group calls.
 * J2C: retarget when VOICE_STATE moves you to a created room.
 * Channel type check when ChannelStore has the channel.
 */
var storage=vendetta.plugin.storage,logger=vendetta.logger,metro=vendetta.metro,ui=vendetta.ui||{};
function log(){try{var a=["[VC247]"];for(var i=0;i<arguments.length;i++)a.push(arguments[i]);if(logger&&logger.log)logger.log.apply(logger,a);}catch(_e){}}
function toast(m){try{if(ui.toasts&&ui.toasts.showToast)ui.toasts.showToast(String(m));}catch(_e){}log("toast:",m);}
function fbp(){try{if(metro.findByProps)return metro.findByProps.apply(metro,arguments);}catch(_e){}return null;}
function fbs(n){try{if(metro.findByStoreName)return metro.findByStoreName(n);}catch(_e){}return null;}

var M={React:null,RN:null,Forms:null,GatewayStore:null,Dispatcher:null,Voice:null,ChannelStore:null,Auth:null};
var running=false,timer=null,watchTimer=null,lastStatus="idle",lastPulse=0,pulseCount=0,unsubs=[],lastSendPath="";
var KEEP_FG_MS=30000,KEEP_BG_MS=12000,WATCH_MS=12000;
var myId="";

function ensure(){
  try{
    if(typeof storage.guildId!=="string")storage.guildId="";
    if(typeof storage.channelId!=="string")storage.channelId="";
    if(typeof storage.selfMute!=="boolean")storage.selfMute=true;
    if(typeof storage.selfDeaf!=="boolean")storage.selfDeaf=false;
    if(typeof storage.selfVideo!=="boolean")storage.selfVideo=false;
    if(typeof storage.selfStream!=="boolean")storage.selfStream=false;
    if(typeof storage.auto!=="boolean")storage.auto=false;
    if(typeof storage.aggressive!=="boolean")storage.aggressive=true;
    if(typeof storage.dragLocal!=="boolean")storage.dragLocal=false;
  }catch(_e){}
}
function resolve(){
  try{M.React=(metro.common&&metro.common.React)||fbp("useState","createElement");}catch(_e){}
  try{M.RN=(ui.components&&ui.components.General)||(metro.common&&metro.common.ReactNative)||fbp("View","Text","ScrollView");}catch(_e2){}
  try{M.Forms=(ui.components&&ui.components.Forms)||fbp("FormSection","FormRow","FormInput")||fbp("FormRow");}catch(_e3){}
  try{M.GatewayStore=fbs("GatewayConnectionStore")||fbs("GatewaySocketStore")||fbp("getSocket");}catch(_e4){}
  try{M.Dispatcher=(metro.common&&metro.common.FluxDispatcher)||fbp("subscribe","dispatch");}catch(_e5){}
  try{M.Voice=fbp("getVoiceChannelId")||fbp("selectVoiceChannel","getVoiceChannelId");}catch(_e6){}
  try{M.ChannelStore=fbs("ChannelStore")||fbp("getChannel");}catch(_e7){}
  try{M.Auth=fbp("getToken","getId")||fbp("getCurrentUser")||fbs("UserStore");}catch(_e8){}
  try{
    if(!myId){
      if(M.Auth&&typeof M.Auth.getId==="function")myId=String(M.Auth.getId()||"");
      if(!myId&&M.Auth&&typeof M.Auth.getCurrentUser==="function"){
        var u=M.Auth.getCurrentUser();if(u&&u.id)myId=String(u.id);
      }
      if(!myId){
        var us=fbs("UserStore");
        if(us&&us.getCurrentUser){var u2=us.getCurrentUser();if(u2&&u2.id)myId=String(u2.id);}
      }
    }
  }catch(_e9){}
}

function getChannel(id){
  try{
    if(M.ChannelStore&&typeof M.ChannelStore.getChannel==="function")
      return M.ChannelStore.getChannel(String(id));
  }catch(_e){}
  return null;
}
function resolveGuildId(channelId){
  var g=String(storage.guildId||"").trim();
  if(g)return g;
  try{
    var ch=getChannel(channelId);
    if(ch){
      var gid=ch.guild_id||ch.guildId;
      if(gid){try{storage.guildId=String(gid);}catch(_e){}return String(gid);}
    }
  }catch(e){log("resolveGuild",String(e));}
  return "";
}
function channelHint(channelId){
  try{
    var ch=getChannel(channelId);
    if(!ch)return "not in cache";
    var t=ch.type;
    /* 2=voice, 13=stage, guild J2C often type 2 under a category */
    if(t===2)return "voice";
    if(t===13)return "stage";
    if(t===0||t===5)return "text(not voice)";
    return "type="+t;
  }catch(_e){return "?";}
}

/**
 * Discord gateway sockets on mobile often JSON.stringify internally.
 * Passing a pre-stringified payload becomes a JSON string literal → ignored.
 * Try OBJECT first, then string, then opcode-split APIs.
 */
function trySendOp4(d){
  var obj={op:4,d:d};
  var raw=JSON.stringify(obj);
  lastSendPath="";

  function attempt(label,fn){
    try{fn();lastSendPath=label;return true;}catch(e){log("try",label,String(e));return false;}
  }

  try{
    resolve();
    var store=M.GatewayStore;
    var sock=null;
    if(store){
      if(typeof store.getSocket==="function")sock=store.getSocket();
      else sock=store.socket||store._socket||null;
    }

    if(sock){
      /* object first */
      if(typeof sock.send==="function"){
        if(attempt("sock.obj",function(){sock.send(obj);}))return true;
        if(attempt("sock.str",function(){sock.send(raw);}))return true;
      }
      /* some builds: send(op, data) */
      if(typeof sock.send==="function"){
        if(attempt("sock.op4",function(){sock.send(4,d);}))return true;
      }
      if(typeof sock.sendGateway==="function"){
        if(attempt("sendGateway",function(){sock.sendGateway(4,d);}))return true;
      }
      if(typeof sock.manageState==="function"){
        if(attempt("manageState",function(){sock.manageState(d);}))return true;
      }
      var ws=sock.webSocket||sock._ws||sock.ws||sock._socket;
      if(ws&&typeof ws.send==="function"){
        if(attempt("ws.str",function(){ws.send(raw);}))return true;
      }
    }
  }catch(e){log("send gate",String(e));}

  try{
    var g=fbp("getSocket");
    if(g&&typeof g.getSocket==="function"){
      var s=g.getSocket();
      if(s&&typeof s.send==="function"){
        if(attempt("fbp.obj",function(){s.send(obj);}))return true;
        if(attempt("fbp.str",function(){s.send(raw);}))return true;
      }
    }
  }catch(_e2){}

  /* Voice state action modules */
  try{
    var vs=fbp("selectVoiceChannel","getVoiceChannelId")||fbp("updateVoiceState");
    if(vs&&typeof vs.updateVoiceState==="function"){
      if(attempt("updateVoiceState",function(){vs.updateVoiceState(d);}))return true;
    }
  }catch(_e3){}

  return false;
}

function presenceJoin(channelId,guildId){
  var cid=channelId?String(channelId):null;
  var gid=guildId?String(guildId):null;
  if(gid==="")gid=null;

  var d={
    guild_id:gid,
    channel_id:cid,
    self_mute:!!storage.selfMute,
    self_deaf:!!storage.selfDeaf,
    self_video:!!storage.selfVideo
  };
  if(storage.selfStream)d.self_stream=true;

  var ok=trySendOp4(d);
  if(ok)log("op4",cid||"leave","g="+gid,"path="+lastSendPath,"hint="+channelHint(cid||""));

  if(cid&&storage.dragLocal===true){
    try{
      var sel=fbp("selectVoiceChannel")||M.Voice;
      if(sel&&typeof sel.selectVoiceChannel==="function"){
        sel.selectVoiceChannel(cid);
        lastSendPath=(lastSendPath||"")+"+drag";
        ok=true;
      }
    }catch(e){log("dragLocal",String(e));}
  }
  return ok;
}

function leaveVC(){
  var g=resolveGuildId(storage.channelId)||String(storage.guildId||"").trim()||null;
  presenceJoin(null,g);
  lastStatus="left";
}

function pulse(reason){
  if(!running)return false;
  var c=String(storage.channelId||"").trim();
  if(!c){lastStatus="need channel id";return false;}
  var g=resolveGuildId(c); /* may be "" → null in presenceJoin */
  var hint=channelHint(c);
  var ok=presenceJoin(c,g||null);
  lastPulse=Date.now();pulseCount++;
  lastStatus=(ok?"OK":"FAIL")+" "+c+" · g="+(g||"null")+" · "+hint+" · #"+pulseCount+" · "+(lastSendPath||"?")+(reason?" · "+reason:"");
  return ok;
}

function scheduleKeep(){
  try{if(timer)clearInterval(timer);}catch(_e){}
  var ms=storage.aggressive?KEEP_BG_MS:KEEP_FG_MS;
  timer=setInterval(function(){try{if(running)pulse("keep");}catch(e){log("keep",String(e));}},ms);
}
function startWatch(){
  try{if(watchTimer)clearInterval(watchTimer);}catch(_e){}
  watchTimer=setInterval(function(){if(running){try{pulse("watch");}catch(e){log("watch",String(e));}}},WATCH_MS);
}

function start(){
  ensure();resolve();
  var c=String(storage.channelId||"").trim();
  if(!c){toast("set channel id");return;}
  /* guild optional — auto or null */
  resolveGuildId(c);
  var hint=channelHint(c);
  if(hint==="text(not voice)"){toast("that id is a text channel");}
  running=true;
  try{storage.auto=true;}catch(_e){}
  pulseCount=0;
  if(!pulse("start")){
    try{
      var sel=fbp("selectVoiceChannel");
      if(sel&&typeof sel.selectVoiceChannel==="function"){
        sel.selectVoiceChannel(c);
        lastSendPath="fallback.select";
        lastStatus="fallback select · "+c;
        toast("gateway miss → local select");
        scheduleKeep();startWatch();
        return;
      }
    }catch(_e2){}
    running=false;toast("op4 failed — no gateway");return;
  }
  scheduleKeep();startWatch();
  toast("VC247 · "+lastSendPath+" · "+hint);
}
function stop(){
  running=false;
  try{if(timer){clearInterval(timer);timer=null;}}catch(_e){}
  try{if(watchTimer){clearInterval(watchTimer);watchTimer=null;}}catch(_e2){}
  try{storage.auto=false;}catch(_e3){}
  try{leaveVC();}catch(_e4){}
  lastStatus="stopped";toast("VC247 off");
}
function toggle(key,label){
  try{storage[key]=!storage[key];}catch(_e){}
  toast(label+"="+!!storage[key]);
  if(running)pulse(label);
}

function onVoiceState(payload){
  if(!running)return;
  try{
    var st=payload;
    if(st&&st.voiceState)st=st.voiceState;
    if(st&&st.state)st=st.state;
    if(!st)return;
    var uid=String(st.userId||st.user_id||"");
    if(myId&&uid&&uid!==myId)return;
    var ch=st.channelId||st.channel_id;
    if(!ch)return;
    var want=String(storage.channelId||"").trim();
    if(String(ch)!==want){
      /* J2C move into created room — lock onto it */
      log("retarget",want,"→",ch);
      try{storage.channelId=String(ch);}catch(_e){}
      var g=st.guildId||st.guild_id;
      if(g){try{storage.guildId=String(g);}catch(_e2){}}
      toast("J2C → "+ch);
      setTimeout(function(){pulse("j2c");},400);
    }
  }catch(e){log("vs",String(e));}
}

function onLoad(){
  try{
    ensure();resolve();
    if(M.Dispatcher&&typeof M.Dispatcher.subscribe==="function"){
      try{var u=M.Dispatcher.subscribe("CONNECTION_OPEN",function(){if(running)setTimeout(function(){pulse("reconnect");scheduleKeep();},1000);});if(typeof u==="function")unsubs.push(u);}catch(_e){}
      try{var u2=M.Dispatcher.subscribe("VOICE_STATE_UPDATE",function(p){onVoiceState(p);if(running)setTimeout(function(){pulse("vs");},1800);});if(typeof u2==="function")unsubs.push(u2);}catch(_e2){}
      try{var u3=M.Dispatcher.subscribe("VOICE_STATE_UPDATES",function(p){onVoiceState(p);});if(typeof u3==="function")unsubs.push(u3);}catch(_e3){}
    }
    try{
      var AppState=(M.RN&&M.RN.AppState)||null;
      if(AppState&&AppState.addEventListener){
        var sub=AppState.addEventListener("change",function(state){
          if(!running)return;
          scheduleKeep();
          setTimeout(function(){pulse(state==="active"?"fg":"bg");},400);
        });
        if(sub&&sub.remove)unsubs.push(function(){try{sub.remove();}catch(_e){}});
      }
    }catch(_e4){}
    if(storage.auto&&storage.channelId)setTimeout(function(){try{start();}catch(_e){}},2500);
    toast("VC247 2.3");
  }catch(e){log("onLoad",String(e));}
}
function onUnload(){stop();for(var i=0;i<unsubs.length;i++){try{unsubs[i]();}catch(_e){}}unsubs.length=0;}

function Settings(){
  try{
    resolve();ensure();
    try{if(vendetta.storage&&vendetta.storage.useProxy)vendetta.storage.useProxy(storage);}catch(_e){}
    var React=M.React,RN=M.RN,Forms=M.Forms;
    if(!React||!React.createElement)return null;
    var status=(running?"ON":"OFF")+" · "+lastStatus;
    var kids=[];
    if(Forms&&Forms.FormRow){
      kids.push(React.createElement(Forms.FormRow,{label:"VC247 2.3",subLabel:status}));
      if(Forms.FormInput){
        kids.push(React.createElement(Forms.FormInput,{title:"Channel ID (required)",value:String(storage.channelId||""),placeholder:"voice channel snowflake",onChange:function(v){try{storage.channelId=String(v||"");}catch(_e){}}}));
        kids.push(React.createElement(Forms.FormInput,{title:"Guild ID (optional)",value:String(storage.guildId||""),placeholder:"auto from channel cache",onChange:function(v){try{storage.guildId=String(v||"");}catch(_e){}}}));
      }
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfMute?"mute ON":"mute OFF",onPress:function(){toggle("selfMute","mute");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfDeaf?"deaf ON":"deaf OFF",onPress:function(){toggle("selfDeaf","deaf");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfVideo?"camera ON":"camera OFF",onPress:function(){toggle("selfVideo","camera");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfStream?"stream ON":"stream OFF",onPress:function(){toggle("selfStream","stream");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.aggressive?"aggressive ON":"aggressive OFF",subLabel:"faster keepalive",onPress:function(){storage.aggressive=!storage.aggressive;if(running)scheduleKeep();}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.dragLocal?"drag local ON":"drag local OFF",subLabel:"ON opens phone VC UI too",onPress:function(){storage.dragLocal=!storage.dragLocal;toast("drag="+!!storage.dragLocal);}}));
      kids.push(React.createElement(Forms.FormRow,{label:running?"STOP":"START",subLabel:lastSendPath||"object-first OP4",onPress:function(){if(running)stop();else start();}}));
      kids.push(React.createElement(Forms.FormRow,{label:"Pulse now",onPress:function(){resolve();pulse("manual");toast(lastStatus);}}));
    }
    var body=Forms&&Forms.FormSection?React.createElement(Forms.FormSection,{title:"VC247"},kids):React.createElement(React.Fragment,null,kids);
    if(RN&&RN.ScrollView)return React.createElement(RN.ScrollView,{style:{flex:1},contentContainerStyle:{paddingBottom:64,flexGrow:1},keyboardShouldPersistTaps:"handled",nestedScrollEnabled:true},body);
    return body;
  }catch(e){log("Settings",String(e));}
  return null;
}
return{onLoad:onLoad,onUnload:onUnload,settings:Settings};
})()
