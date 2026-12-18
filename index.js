(()=>{
/**
 * VC247 2.0.0 by sy — Endcord only.
 * fade voice.py shape: gateway OP 4 presence stay — NEVER selectVoiceChannel
 * (that dragged the local client into the VC UI).
 * Flags: self_mute, self_deaf, self_video, self_stream.
 * Keepalive + watch + rejoin on CONNECTION_OPEN / VOICE_STATE drop.
 * Note: fully killing the app ends the JS process; true offline 24/7 needs an external gateway.
 * While Endcord is backgrounded, aggressive OP4 holds the account in channel.
 */
var storage=vendetta.plugin.storage,logger=vendetta.logger,metro=vendetta.metro,ui=vendetta.ui||{},patcher=vendetta.patcher;
function log(){try{var a=["[VC247]"];for(var i=0;i<arguments.length;i++)a.push(arguments[i]);if(logger&&logger.log)logger.log.apply(logger,a);}catch(_e){}}
function toast(m){try{if(ui.toasts&&ui.toasts.showToast)ui.toasts.showToast(String(m));}catch(_e){}log("toast:",m);}
function fbp(){try{if(metro.findByProps)return metro.findByProps.apply(metro,arguments);}catch(_e){}return null;}
function fbs(n){try{if(metro.findByStoreName)return metro.findByStoreName(n);}catch(_e){}return null;}

var M={React:null,RN:null,Forms:null,GatewayStore:null,Dispatcher:null,Voice:null,Auth:null,AppState:null};
var running=false,timer=null,watchTimer=null,lastStatus="idle",lastPulse=0,pulseCount=0,unsubs=[];
var KEEP_FG_MS=40000,KEEP_BG_MS=18000,WATCH_MS=20000;

function ensure(){
  try{
    if(typeof storage.guildId!=="string")storage.guildId="";
    if(typeof storage.channelId!=="string")storage.channelId="";
    if(typeof storage.selfMute!=="boolean")storage.selfMute=true;
    if(typeof storage.selfDeaf!=="boolean")storage.selfDeaf=true;
    if(typeof storage.selfVideo!=="boolean")storage.selfVideo=false;
    if(typeof storage.selfStream!=="boolean")storage.selfStream=false;
    if(typeof storage.auto!=="boolean")storage.auto=false;
    if(typeof storage.aggressive!=="boolean")storage.aggressive=true;
    /* dragLocal: never default true — was the bug */
    if(typeof storage.dragLocal!=="boolean")storage.dragLocal=false;
  }catch(_e){}
}
function resolve(){
  try{M.React=(metro.common&&metro.common.React)||fbp("useState","createElement");}catch(_e){}
  try{M.RN=(ui.components&&ui.components.General)||(metro.common&&metro.common.ReactNative)||fbp("View","Text","ScrollView");}catch(_e2){}
  try{M.Forms=(ui.components&&ui.components.Forms)||fbp("FormSection","FormRow","FormInput")||fbp("FormRow");}catch(_e3){}
  try{M.GatewayStore=fbs("GatewayConnectionStore")||fbs("GatewaySocketStore")||fbp("getSocket","connect");}catch(_e4){}
  try{M.Dispatcher=(metro.common&&metro.common.FluxDispatcher)||fbp("subscribe","dispatch");}catch(_e5){}
  try{M.Voice=fbp("selectVoiceChannel","getVoiceChannelId")||fbp("getVoiceChannelId");}catch(_e6){}
  try{M.Auth=fbs("AuthenticationStore")||fbp("getToken");}catch(_e7){}
  try{M.AppState=(M.RN&&M.RN.AppState)||fbp("addEventListener","currentState");}catch(_e8){}
}

function isBackground(){
  try{var AS=M.AppState||(M.RN&&M.RN.AppState);if(AS&&AS.currentState)return AS.currentState!=="active";}catch(_e){}
  return false;
}
function keepInterval(){return (storage.aggressive||isBackground())?KEEP_BG_MS:KEEP_FG_MS;}

function getSocket(){
  try{var store=M.GatewayStore;if(store&&typeof store.getSocket==="function")return store.getSocket();}catch(_e){}
  return null;
}
function sendJson(obj){
  try{
    var sock=getSocket();if(!sock)return false;
    var raw=JSON.stringify(obj);
    if(typeof sock.send==="function"){sock.send(raw);return true;}
    var ws=sock.webSocket||sock._ws||sock.ws;
    if(ws&&typeof ws.send==="function"){ws.send(raw);return true;}
  }catch(e){log("sendJson",String(e));}
  return false;
}

/**
 * Server-side voice state only (fade gateway path).
 * Does NOT call selectVoiceChannel unless dragLocal is explicitly on.
 */
function presenceJoin(channelId,guildId){
  var cid=channelId?String(channelId):null;
  var gid=guildId?String(guildId):null;
  var mute=!!storage.selfMute,deaf=!!storage.selfDeaf;
  var video=!!storage.selfVideo,stream=!!storage.selfStream;
  var ok=false;

  var d={
    guild_id:gid,
    channel_id:cid,
    self_mute:mute,
    self_deaf:deaf,
    self_video:!!video
  };
  /* Discord accepts self_stream on some builds; include when set (fade selfstream) */
  if(stream)d.self_stream=true;

  if(sendJson({op:4,d:d})){ok=true;log("op4",cid||"leave","m="+mute,"d="+deaf,"v="+video,"s="+stream);}

  /* optional local UI join — OFF by default so account joins without dragging you */
  if(cid&&storage.dragLocal){
    try{
      if(M.Voice&&typeof M.Voice.selectVoiceChannel==="function"){
        M.Voice.selectVoiceChannel(cid);ok=true;log("dragLocal select",cid);
      }
    }catch(e){log("dragLocal",String(e));}
  }
  return ok;
}
function leaveVC(){
  var g=String(storage.guildId||"").trim()||null;
  presenceJoin(null,g);
  if(storage.dragLocal){
    try{if(M.Voice&&typeof M.Voice.selectVoiceChannel==="function")M.Voice.selectVoiceChannel(null);}catch(_e){}
  }
  lastStatus="left";
}

function currentVoiceChannelId(){
  try{if(M.Voice&&typeof M.Voice.getVoiceChannelId==="function"){var id=M.Voice.getVoiceChannelId();if(id)return String(id);}}catch(_e){}
  try{var m=fbp("getVoiceChannelId");if(m&&m.getVoiceChannelId){var id2=m.getVoiceChannelId();if(id2)return String(id2);}}catch(_e2){}
  return "";
}
function inTargetChannel(){
  var want=String(storage.channelId||"").trim();
  if(!want)return false;
  var cur=currentVoiceChannelId();
  /* without dragLocal, local client may not report channel — still pulse OP4 */
  if(!cur)return false;
  return cur===want;
}

function pulse(reason){
  if(!running)return false;
  var c=String(storage.channelId||"").trim();
  var g=String(storage.guildId||"").trim();
  if(!c){lastStatus="need channel id";return false;}
  var force=reason==="start"||reason==="reconnect"||reason==="kick"||reason==="bg"||reason==="flag";
  if(!force&&inTargetChannel()&&(Date.now()-lastPulse)<keepInterval()*0.55){
    lastStatus="holding "+c;return true;
  }
  var ok=presenceJoin(c,g||null);
  lastPulse=Date.now();pulseCount++;
  lastStatus=(ok?"op4 "+c:"op4 FAIL "+c)+(reason?" · "+reason:"");
  log("pulse",lastStatus,"#"+pulseCount);
  return ok;
}

function scheduleKeep(){
  try{if(timer)clearInterval(timer);}catch(_e){}
  if(!running)return;
  var ms=keepInterval();
  timer=setInterval(function(){try{pulse("keep");}catch(e){log("keep",String(e));}},ms);
  log("keep",ms);
}
function startWatch(){
  try{if(watchTimer)clearInterval(watchTimer);}catch(_e){}
  if(!running)return;
  watchTimer=setInterval(function(){
    if(!running)return;
    try{
      /* if local reports a different channel or empty while dragLocal, reassert */
      var cur=currentVoiceChannelId();
      var want=String(storage.channelId||"");
      if(storage.dragLocal&&cur&&want&&cur!==want)pulse("kick");
      else if(!storage.dragLocal)pulse("flag"); /* always reassert account state */
    }catch(e){log("watch",String(e));}
  },WATCH_MS);
}

function start(){
  ensure();resolve();
  var c=String(storage.channelId||"").trim();
  if(!c){toast("set channel id");return;}
  running=true;try{storage.auto=true;}catch(_e){}
  pulseCount=0;pulse("start");scheduleKeep();startWatch();
  toast("VC247 ON · gateway only · "+c);
  lastStatus="running · "+c;
}
function stop(){
  running=false;
  try{if(timer){clearInterval(timer);timer=null;}}catch(_e){}
  try{if(watchTimer){clearInterval(watchTimer);watchTimer=null;}}catch(_e2){}
  try{storage.auto=false;}catch(_e3){}
  try{leaveVC();}catch(_e4){}
  lastStatus="stopped";toast("VC247 OFF");
}
function reconnect(){
  resolve();
  if(!running){start();return;}
  leaveVC();
  setTimeout(function(){pulse("reconnect");scheduleKeep();},700);
  toast("rejoin…");
}

function toggleMute(){storage.selfMute=!storage.selfMute;if(running)pulse("mute");toast("mute="+!!storage.selfMute);}
function toggleDeaf(){storage.selfDeaf=!storage.selfDeaf;if(running)pulse("deaf");toast("deaf="+!!storage.selfDeaf);}
function toggleVideo(){storage.selfVideo=!storage.selfVideo;if(running)pulse("camera");toast("camera="+!!storage.selfVideo);}
function toggleStream(){storage.selfStream=!storage.selfStream;if(running)pulse("stream");toast("stream="+!!storage.selfStream);}

function onLoad(){
  try{
    ensure();resolve();
    if(M.Dispatcher&&typeof M.Dispatcher.subscribe==="function"){
      try{
        var u=M.Dispatcher.subscribe("CONNECTION_OPEN",function(){
          if(running)setTimeout(function(){resolve();pulse("reconnect");scheduleKeep();},1200);
        });
        if(typeof u==="function")unsubs.push(u);
      }catch(_e){}
      try{
        var u2=M.Dispatcher.subscribe("VOICE_STATE_UPDATE",function(){
          if(running)setTimeout(function(){try{pulse("kick");}catch(_e){}},2000);
        });
        if(typeof u2==="function")unsubs.push(u2);
      }catch(_e2){}
    }
    try{
      var AS=M.AppState||(M.RN&&M.RN.AppState);
      if(AS&&typeof AS.addEventListener==="function"){
        var sub=AS.addEventListener("change",function(state){
          if(!running)return;
          if(state==="background"||state==="inactive"){scheduleKeep();setTimeout(function(){pulse("bg");},500);}
          else if(state==="active"){scheduleKeep();setTimeout(function(){pulse("fg");},800);}
        });
        if(sub&&typeof sub.remove==="function")unsubs.push(function(){sub.remove();});
        else if(typeof sub==="function")unsubs.push(sub);
      }
    }catch(_e3){}
    if(storage.auto&&storage.channelId)setTimeout(function(){try{start();}catch(_e){}},2800);
    toast("VC247 2.0 · OP4 only (no drag)");
    log("onLoad 2.0.0");
  }catch(e){log("onLoad",String(e));}
}
function onUnload(){
  stop();
  for(var i=0;i<unsubs.length;i++){try{unsubs[i]();}catch(_e){}}
  unsubs.length=0;
}

function Settings(){
  try{
    resolve();ensure();
    try{if(vendetta.storage&&vendetta.storage.useProxy)vendetta.storage.useProxy(storage);}catch(_e){}
    var React=M.React,RN=M.RN,Forms=M.Forms;
    if(!React||!React.createElement)return null;
    var status=(running?"ON":"OFF")+" · "+lastStatus+" · pulses "+pulseCount;

    if(Forms&&Forms.FormRow){
      try{
        var kids=[];
        kids.push(React.createElement(Forms.FormRow,{label:"VC247 2.0",subLabel:status}));
        kids.push(React.createElement(Forms.FormRow,{label:"Mode: gateway OP 4 only",subLabel:"account joins — you stay out of local VC UI"}));
        if(Forms.FormInput){
          kids.push(React.createElement(Forms.FormInput,{title:"Guild ID (optional)",value:String(storage.guildId||""),placeholder:"guild snowflake",onChange:function(v){try{storage.guildId=String(v||"");}catch(_e){}}}));
          kids.push(React.createElement(Forms.FormInput,{title:"Channel ID (required)",value:String(storage.channelId||""),placeholder:"voice channel id",onChange:function(v){try{storage.channelId=String(v||"");}catch(_e){}}}));
        }
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfMute?"self_mute ON":"self_mute OFF",onPress:toggleMute}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfDeaf?"self_deaf ON":"self_deaf OFF",onPress:toggleDeaf}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfVideo?"self_camera ON":"self_camera OFF",subLabel:"OP4 self_video",onPress:toggleVideo}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfStream?"self_stream ON":"self_stream OFF",subLabel:"OP4 self_stream",onPress:toggleStream}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.aggressive?"aggressive keep ON":"aggressive keep OFF",subLabel:"faster pulse in background",onPress:function(){storage.aggressive=!storage.aggressive;scheduleKeep();toast("agg="+!!storage.aggressive);}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.dragLocal?"drag local UI ON":"drag local UI OFF",subLabel:"OFF = token/gateway only (recommended)",onPress:function(){storage.dragLocal=!storage.dragLocal;toast("dragLocal="+!!storage.dragLocal);}}));
        kids.push(React.createElement(Forms.FormRow,{label:running?"STOP":"START",subLabel:"OP4 stay",onPress:function(){if(running)stop();else start();}}));
        kids.push(React.createElement(Forms.FormRow,{label:"Rejoin / pulse now",onPress:function(){resolve();if(running)reconnect();else pulse("manual");toast(lastStatus);}}));
        var body=Forms.FormSection?React.createElement(Forms.FormSection,{title:"VC247"},kids):React.createElement(React.Fragment,null,kids);
        if(RN&&RN.ScrollView)return React.createElement(RN.ScrollView,{style:{flex:1},contentContainerStyle:{paddingBottom:48},keyboardShouldPersistTaps:"handled",nestedScrollEnabled:true},body);
        return body;
      }catch(e){log("forms",String(e));}
    }
    if(RN&&RN.Text){
      try{
        var Scroll=RN.ScrollView||RN.View,Touch=RN.TouchableOpacity||RN.Pressable||RN.View,TI=RN.TextInput,rows=[];
        rows.push(React.createElement(RN.Text,{key:"t",style:{color:"#fff",fontSize:18,margin:16,fontWeight:"700"}},"VC247 2.0"));
        rows.push(React.createElement(RN.Text,{key:"s",style:{color:"#888",marginHorizontal:16,marginBottom:8}},status));
        if(TI){
          rows.push(React.createElement(TI,{key:"g",value:String(storage.guildId||""),placeholder:"Guild ID",placeholderTextColor:"#666",onChangeText:function(v){storage.guildId=v;},style:{color:"#fff",backgroundColor:"#1e1f22",marginHorizontal:16,marginBottom:8,borderRadius:8,padding:12}}));
          rows.push(React.createElement(TI,{key:"c",value:String(storage.channelId||""),placeholder:"Channel ID",placeholderTextColor:"#666",onChangeText:function(v){storage.channelId=v;},style:{color:"#fff",backgroundColor:"#1e1f22",marginHorizontal:16,marginBottom:8,borderRadius:8,padding:12}}));
        }
        rows.push(React.createElement(Touch,{key:"go",onPress:function(){if(running)stop();else start();},style:{padding:14,backgroundColor:running?"#ED4245":"#5865F2",margin:16,borderRadius:8}},
          React.createElement(RN.Text,{style:{color:"#fff",textAlign:"center",fontWeight:"700"}},running?"STOP":"START (OP4 only)")));
        return React.createElement(Scroll,{style:{flex:1},contentContainerStyle:{paddingBottom:48},keyboardShouldPersistTaps:"handled"},rows);
      }catch(e){log("rn",String(e));}
    }
  }catch(e){log("Settings",String(e));}
  return null;
}

return{onLoad:onLoad,onUnload:onUnload,settings:Settings};
})()
