(()=>{
/**
 * VC247 2.4.0 by sy — Endcord only.
 * Real Discord path: socket.voiceStateUpdate({guildId,channelId,selfMute,selfDeaf,selfVideo})
 * then raw OP4 snake_case string on webSocket. Guild optional (auto). J2C retarget.
 * Default mute on, deaf off. dragLocal optional.
 */
var storage=vendetta.plugin.storage,logger=vendetta.logger,metro=vendetta.metro,ui=vendetta.ui||{};
function log(){try{var a=["[VC247]"];for(var i=0;i<arguments.length;i++)a.push(arguments[i]);if(logger&&logger.log)logger.log.apply(logger,a);}catch(_e){}}
function toast(m){try{if(ui.toasts&&ui.toasts.showToast)ui.toasts.showToast(String(m));}catch(_e){}log("toast:",m);}
function fbp(){try{if(metro.findByProps)return metro.findByProps.apply(metro,arguments);}catch(_e){}return null;}
function fbs(n){try{if(metro.findByStoreName)return metro.findByStoreName(n);}catch(_e){}return null;}

var M={React:null,RN:null,Forms:null,GatewayStore:null,Dispatcher:null,Voice:null,ChannelStore:null,Auth:null};
var running=false,timer=null,watchTimer=null,lastStatus="idle",lastPulse=0,pulseCount=0,unsubs=[],lastSendPath="",myId="";
var KEEP_FG_MS=28000,KEEP_BG_MS=10000,WATCH_MS=12000;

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
  try{M.RN=(ui.components&&ui.components.General)||(metro.common&&metro.common.ReactNative)||fbp("View","Text","ScrollView","Dimensions");}catch(_e2){}
  try{M.Forms=(ui.components&&ui.components.Forms)||fbp("FormSection","FormRow","FormInput")||fbp("FormRow");}catch(_e3){}
  try{M.GatewayStore=fbs("GatewayConnectionStore")||fbs("GatewaySocketStore")||fbp("getSocket","voiceStateUpdate")||fbp("getSocket");}catch(_e4){}
  try{M.Dispatcher=(metro.common&&metro.common.FluxDispatcher)||fbp("subscribe","dispatch");}catch(_e5){}
  try{M.Voice=fbp("selectVoiceChannel","getVoiceChannelId")||fbp("getVoiceChannelId");}catch(_e6){}
  try{M.ChannelStore=fbs("ChannelStore")||fbp("getChannel");}catch(_e7){}
  try{M.Auth=fbp("getToken","getId")||fbs("UserStore");}catch(_e8){}
  try{
    if(!myId){
      var us=fbs("UserStore");
      if(us&&us.getCurrentUser){var u=us.getCurrentUser();if(u&&u.id)myId=String(u.id);}
    }
  }catch(_e9){}
}

function getChannel(id){
  try{if(M.ChannelStore&&M.ChannelStore.getChannel)return M.ChannelStore.getChannel(String(id));}catch(_e){}
  return null;
}
function resolveGuildId(channelId){
  var g=String(storage.guildId||"").trim();
  if(g)return g;
  try{
    var ch=getChannel(channelId);
    if(ch){var gid=ch.guild_id||ch.guildId;if(gid){storage.guildId=String(gid);return String(gid);}}
  }catch(_e){}
  return "";
}
function channelHint(id){
  try{
    var ch=getChannel(id);if(!ch)return "uncached";
    if(ch.type===2)return "voice";
    if(ch.type===13)return "stage";
    if(ch.type===0||ch.type===5)return "TEXT-not-voice";
    return "type"+ch.type;
  }catch(_e){return "?";}
}

function getSocket(){
  resolve();
  try{
    var store=M.GatewayStore;
    if(store&&typeof store.getSocket==="function"){
      var s=store.getSocket();
      if(s)return s;
    }
    if(store&&store.socket)return store.socket;
  }catch(_e){}
  try{
    var g=fbp("getSocket");
    if(g&&typeof g.getSocket==="function")return g.getSocket();
  }catch(_e2){}
  return null;
}

/**
 * Prefer Discord's own voiceStateUpdate (camelCase) — this is what the client uses.
 * Fall back to raw OP4 on the underlying WebSocket as JSON text.
 */
function sendVoiceState(channelId,guildId){
  var cid=channelId?String(channelId):null;
  var gid=guildId?String(guildId):null;
  if(gid==="")gid=null;

  var mute=!!storage.selfMute;
  var deaf=!!storage.selfDeaf;
  var video=!!storage.selfVideo;
  var stream=!!storage.selfStream;

  var sock=getSocket();
  lastSendPath="";

  /* 1) socket.voiceStateUpdate — real client API */
  if(sock&&typeof sock.voiceStateUpdate==="function"){
    try{
      sock.voiceStateUpdate({
        guildId:gid,
        channelId:cid,
        selfMute:mute,
        selfDeaf:deaf,
        selfVideo:video,
        selfStream:stream
      });
      lastSendPath="voiceStateUpdate";
      log("vsu",cid,gid);
      return true;
    }catch(e){log("vsu fail",String(e));}
    /* alternate key style some builds use */
    try{
      sock.voiceStateUpdate({
        guild_id:gid,
        channel_id:cid,
        self_mute:mute,
        self_deaf:deaf,
        self_video:video,
        self_stream:stream
      });
      lastSendPath="voiceStateUpdate.snake";
      return true;
    }catch(e2){log("vsu.snake fail",String(e2));}
  }

  /* 2) store-level voiceStateUpdate */
  try{
    var store=M.GatewayStore;
    if(store&&typeof store.voiceStateUpdate==="function"){
      store.voiceStateUpdate({guildId:gid,channelId:cid,selfMute:mute,selfDeaf:deaf,selfVideo:video});
      lastSendPath="store.vsu";
      return true;
    }
  }catch(e3){log("store.vsu",String(e3));}

  /* 3) findByProps voiceStateUpdate */
  try{
    var mod=fbp("voiceStateUpdate");
    if(mod&&typeof mod.voiceStateUpdate==="function"){
      mod.voiceStateUpdate({guildId:gid,channelId:cid,selfMute:mute,selfDeaf:deaf,selfVideo:video});
      lastSendPath="fbp.vsu";
      return true;
    }
  }catch(e4){}

  /* 4) raw OP4 on websocket — snake_case wire format as JSON TEXT */
  var payload={
    op:4,
    d:{
      guild_id:gid,
      channel_id:cid,
      self_mute:mute,
      self_deaf:deaf,
      self_video:video
    }
  };
  if(stream)payload.d.self_stream=true;
  var raw=JSON.stringify(payload);

  if(sock){
    try{
      if(typeof sock.send==="function"){
        /* try object then string */
        try{sock.send(payload);lastSendPath="sock.obj";return true;}catch(_e){}
        try{sock.send(raw);lastSendPath="sock.str";return true;}catch(_e2){}
      }
    }catch(e5){}
    var ws=sock.webSocket||sock._ws||sock.ws;
    if(ws&&typeof ws.send==="function"){
      try{ws.send(raw);lastSendPath="ws.str";return true;}catch(e6){}
    }
  }

  /* 5) selectVoiceChannel as last resort (also if dragLocal) */
  if(cid&&(storage.dragLocal||true)){
    /* only auto fallback when all gateway paths failed — still don't force UI unless dragLocal;
       but for join reliability allow one selectVoiceChannel call without staying in drag mode */
  }
  try{
    var sel=M.Voice||fbp("selectVoiceChannel");
    if(sel&&typeof sel.selectVoiceChannel==="function"&&cid){
      sel.selectVoiceChannel(cid);
      lastSendPath="selectVoiceChannel";
      return true;
    }
  }catch(e7){log("select",String(e7));}

  return false;
}

function presenceJoin(channelId,guildId){
  return sendVoiceState(channelId,guildId);
}
function leaveVC(){
  var g=resolveGuildId(storage.channelId)||String(storage.guildId||"").trim()||null;
  sendVoiceState(null,g);
  lastStatus="left";
}

function pulse(reason){
  if(!running)return false;
  var c=String(storage.channelId||"").trim();
  if(!c){lastStatus="need channel id";return false;}
  var g=resolveGuildId(c);
  var hint=channelHint(c);
  var ok=sendVoiceState(c,g||null);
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
  watchTimer=setInterval(function(){if(running){try{pulse("watch");}catch(e){}}},WATCH_MS);
}

function start(){
  ensure();resolve();
  var c=String(storage.channelId||"").trim();
  if(!c){toast("set channel id");return;}
  resolveGuildId(c);
  var hint=channelHint(c);
  if(hint==="TEXT-not-voice")toast("warning: id looks like TEXT channel");
  running=true;
  try{storage.auto=true;}catch(_e){}
  pulseCount=0;
  if(!pulse("start")){running=false;toast("join failed — no path");return;}
  scheduleKeep();startWatch();
  toast("VC247 · "+lastSendPath+" · "+hint);
}
function stop(){
  running=false;
  try{if(timer){clearInterval(timer);timer=null;}}catch(_e){}
  try{if(watchTimer){clearInterval(watchTimer);watchTimer=null;}}catch(_e2){}
  try{storage.auto=false;}catch(_e3){}
  try{leaveVC();}catch(_e4){}
  /* leave local UI too if we used select */
  try{
    var sel=fbp("selectVoiceChannel");
    if(sel&&sel.selectVoiceChannel)sel.selectVoiceChannel(null);
  }catch(_e5){}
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
    if(st&&st.voiceStates&&st.voiceStates[0])st=st.voiceStates[0];
    if(st&&st.voiceState)st=st.voiceState;
    if(st&&st.state)st=st.state;
    if(!st)return;
    var uid=String(st.userId||st.user_id||"");
    if(myId&&uid&&uid!==myId)return;
    var ch=st.channelId||st.channel_id;
    if(!ch)return;
    var want=String(storage.channelId||"").trim();
    if(String(ch)!==want){
      log("j2c retarget",want,"→",ch);
      storage.channelId=String(ch);
      var g=st.guildId||st.guild_id;
      if(g)storage.guildId=String(g);
      toast("moved → "+ch);
      setTimeout(function(){pulse("j2c");},500);
    }
  }catch(e){log("vs",String(e));}
}

function onLoad(){
  try{
    ensure();resolve();
    if(M.Dispatcher&&typeof M.Dispatcher.subscribe==="function"){
      try{var u=M.Dispatcher.subscribe("CONNECTION_OPEN",function(){if(running)setTimeout(function(){pulse("reconnect");scheduleKeep();},900);});if(typeof u==="function")unsubs.push(u);}catch(_e){}
      try{var u2=M.Dispatcher.subscribe("VOICE_STATE_UPDATE",function(p){onVoiceState(p);});if(typeof u2==="function")unsubs.push(u2);}catch(_e2){}
      try{var u3=M.Dispatcher.subscribe("VOICE_STATE_UPDATES",function(p){onVoiceState(p);});if(typeof u3==="function")unsubs.push(u3);}catch(_e3){}
    }
    try{
      var AppState=(M.RN&&M.RN.AppState)||null;
      if(AppState&&AppState.addEventListener){
        var sub=AppState.addEventListener("change",function(state){
          if(!running)return;
          scheduleKeep();
          setTimeout(function(){pulse(state==="active"?"fg":"bg");},350);
        });
        if(sub&&sub.remove)unsubs.push(function(){try{sub.remove();}catch(_e){}});
      }
    }catch(_e4){}
    if(storage.auto&&storage.channelId)setTimeout(function(){try{start();}catch(_e){}},2500);
    toast("VC247 2.4 · voiceStateUpdate");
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
      kids.push(React.createElement(Forms.FormRow,{label:"VC247 2.4",subLabel:status}));
      if(Forms.FormInput){
        kids.push(React.createElement(Forms.FormInput,{title:"Channel ID",value:String(storage.channelId||""),placeholder:"voice channel id",onChange:function(v){try{storage.channelId=String(v||"");}catch(_e){}}}));
        kids.push(React.createElement(Forms.FormInput,{title:"Guild ID (optional)",value:String(storage.guildId||""),placeholder:"auto",onChange:function(v){try{storage.guildId=String(v||"");}catch(_e){}}}));
      }
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfMute?"mute ON":"mute OFF",onPress:function(){toggle("selfMute","mute");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfDeaf?"deaf ON":"deaf OFF",onPress:function(){toggle("selfDeaf","deaf");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfVideo?"camera ON":"camera OFF",onPress:function(){toggle("selfVideo","camera");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.selfStream?"stream ON":"stream OFF",onPress:function(){toggle("selfStream","stream");}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.aggressive?"aggressive ON":"aggressive OFF",onPress:function(){storage.aggressive=!storage.aggressive;if(running)scheduleKeep();}}));
      kids.push(React.createElement(Forms.FormRow,{label:storage.dragLocal?"drag local ON":"drag local OFF",subLabel:"also open phone VC UI",onPress:function(){storage.dragLocal=!storage.dragLocal;}}));
      kids.push(React.createElement(Forms.FormRow,{label:running?"STOP":"START",subLabel:lastSendPath||"voiceStateUpdate",onPress:function(){if(running)stop();else start();}}));
      kids.push(React.createElement(Forms.FormRow,{label:"Pulse now",onPress:function(){pulse("manual");toast(lastStatus);}}));
    }
    var body=Forms&&Forms.FormSection?React.createElement(Forms.FormSection,{title:"VC247"},kids):React.createElement(React.Fragment,null,kids);
    var maxH=640;
    try{
      var Dim=(M.RN&&M.RN.Dimensions)||fbp("get","set");
      if(Dim&&Dim.get)maxH=Math.floor(Dim.get("window").height*0.75);
    }catch(_e){}
    if(RN&&RN.ScrollView){
      return React.createElement(RN.ScrollView,{
        style:{maxHeight:maxH},
        contentContainerStyle:{paddingBottom:80},
        keyboardShouldPersistTaps:"handled",
        nestedScrollEnabled:true,
        showsVerticalScrollIndicator:true
      },body);
    }
    return body;
  }catch(e){log("Settings",String(e));}
  return null;
}
return{onLoad:onLoad,onUnload:onUnload,settings:Settings};
})()
