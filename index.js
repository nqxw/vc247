(()=>{
/**
 * VC247 2.2.0 by sy — Endcord only.
 * Multi-path OP4 send (socket object/string, NativeModules, live WS).
 * Auto guild_id from ChannelStore. self_mute/deaf/video/stream.
 * dragLocal OFF by default. Optional local join toggle separate.
 */
var storage=vendetta.plugin.storage,logger=vendetta.logger,metro=vendetta.metro,ui=vendetta.ui||{};
function log(){try{var a=["[VC247]"];for(var i=0;i<arguments.length;i++)a.push(arguments[i]);if(logger&&logger.log)logger.log.apply(logger,a);}catch(_e){}}
function toast(m){try{if(ui.toasts&&ui.toasts.showToast)ui.toasts.showToast(String(m));}catch(_e){}log("toast:",m);}
function fbp(){try{if(metro.findByProps)return metro.findByProps.apply(metro,arguments);}catch(_e){}return null;}
function fbs(n){try{if(metro.findByStoreName)return metro.findByStoreName(n);}catch(_e){}return null;}

var M={React:null,RN:null,Forms:null,GatewayStore:null,Dispatcher:null,Voice:null,ChannelStore:null,NativeWS:null};
var running=false,timer=null,watchTimer=null,lastStatus="idle",lastPulse=0,pulseCount=0,unsubs=[],lastSendPath="";
var KEEP_FG_MS=30000,KEEP_BG_MS=12000,WATCH_MS=15000;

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
  try{
    var NM=null;
    if(typeof require==="function"){try{NM=require("react-native").NativeModules;}catch(_e){}}
    if(!NM&&metro.common&&metro.common.ReactNative)NM=metro.common.ReactNative.NativeModules;
    if(NM&&NM.WebSocketModule)M.NativeWS=NM.WebSocketModule;
  }catch(_e8){}
}

function resolveGuildId(channelId){
  var g=String(storage.guildId||"").trim();
  if(g)return g;
  try{
    if(M.ChannelStore&&typeof M.ChannelStore.getChannel==="function"){
      var ch=M.ChannelStore.getChannel(String(channelId));
      if(ch){
        var gid=ch.guild_id||ch.guildId;
        if(gid){try{storage.guildId=String(gid);}catch(_e){}return String(gid);}
      }
    }
  }catch(e){log("resolveGuild",String(e));}
  return "";
}

function trySendRaw(raw,obj){
  /* 1) GatewayStore socket */
  try{
    resolve();
    var store=M.GatewayStore;
    if(store){
      var sock=typeof store.getSocket==="function"?store.getSocket():(store.socket||null);
      if(sock){
        if(typeof sock.send==="function"){
          try{sock.send(raw);lastSendPath="sock.str";return true;}catch(_e){}
          try{sock.send(obj);lastSendPath="sock.obj";return true;}catch(_e2){}
        }
        if(typeof sock.sendGateway==="function"){try{sock.sendGateway(4,obj.d);lastSendPath="sendGateway";return true;}catch(_e3){}}
        var ws=sock.webSocket||sock._ws||sock.ws||sock._socket;
        if(ws&&typeof ws.send==="function"){try{ws.send(raw);lastSendPath="sock.ws";return true;}catch(_e4){}}
      }
    }
  }catch(e){log("send1",String(e));}

  /* 2) findByProps gateway helpers */
  try{
    var g=fbp("getSocket","socket");
    if(g&&typeof g.getSocket==="function"){
      var s=g.getSocket();
      if(s&&typeof s.send==="function"){
        try{s.send(raw);lastSendPath="fbp.str";return true;}catch(_e){}
        try{s.send(obj);lastSendPath="fbp.obj";return true;}catch(_e2){}
      }
    }
  }catch(_e5){}

  /* 3) NativeModules WebSocketModule — last open discord gateway */
  try{
    if(M.NativeWS&&typeof M.NativeWS.send==="function"){
      /* can't know socketId easily — skip unless we tracked it */
    }
  }catch(_e6){}

  /* 4) VoiceStateUpdate action modules */
  try{
    var vs=fbp("setSelfMute","setSelfDeaf")||fbp("toggleSelfMute")||fbp("updateVoiceState");
    if(vs&&typeof vs.updateVoiceState==="function"){
      vs.updateVoiceState(obj.d);lastSendPath="updateVoiceState";return true;
    }
  }catch(_e7){}

  return false;
}

function sendOp4(d){
  var obj={op:4,d:d};
  var raw=JSON.stringify(obj);
  var ok=trySendRaw(raw,obj);
  if(!ok)log("sendOp4 failed all paths");
  return ok;
}

function presenceJoin(channelId,guildId){
  var cid=channelId?String(channelId):null;
  var gid=guildId?String(guildId):null;
  var d={
    guild_id:gid,
    channel_id:cid,
    self_mute:!!storage.selfMute,
    self_deaf:!!storage.selfDeaf,
    self_video:!!storage.selfVideo
  };
  if(storage.selfStream)d.self_stream=true;
  var ok=sendOp4(d);
  if(ok)log("op4",cid||"leave","g="+gid,"path="+lastSendPath);

  if(cid&&storage.dragLocal===true){
    try{
      var sel=fbp("selectVoiceChannel")||M.Voice;
      if(sel&&typeof sel.selectVoiceChannel==="function"){
        sel.selectVoiceChannel(cid);
        log("dragLocal select",cid);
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
  var g=resolveGuildId(c);
  if(!g){lastStatus="need guild id";toast("set Guild ID");return false;}
  var ok=presenceJoin(c,g);
  lastPulse=Date.now();pulseCount++;
  lastStatus=(ok?"OK "+c:"FAIL")+" · g="+g+" · #"+pulseCount+" · "+(lastSendPath||"?")+(reason?" · "+reason:"");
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
  var g=resolveGuildId(c);
  if(!g){toast("set Guild ID (required)");return;}
  running=true;
  try{storage.auto=true;}catch(_e){}
  pulseCount=0;
  if(!pulse("start")){
    /* one more path: local select as last resort without marking dragLocal permanent */
    try{
      var sel=fbp("selectVoiceChannel");
      if(sel&&typeof sel.selectVoiceChannel==="function"){
        sel.selectVoiceChannel(c);
        lastSendPath="fallback.select";
        lastStatus="fallback selectVoiceChannel · "+c;
        toast("gateway fail → local select fallback");
        scheduleKeep();startWatch();
        return;
      }
    }catch(_e2){}
    running=false;toast("op4 failed — no gateway path");return;
  }
  scheduleKeep();startWatch();
  toast("VC247 · "+lastSendPath+" · "+c);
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

function onLoad(){
  try{
    ensure();resolve();
    if(M.Dispatcher&&typeof M.Dispatcher.subscribe==="function"){
      try{var u=M.Dispatcher.subscribe("CONNECTION_OPEN",function(){if(running)setTimeout(function(){pulse("reconnect");scheduleKeep();},1000);});if(typeof u==="function")unsubs.push(u);}catch(_e){}
      try{var u2=M.Dispatcher.subscribe("VOICE_STATE_UPDATE",function(){if(running)setTimeout(function(){pulse("vs");},1500);});if(typeof u2==="function")unsubs.push(u2);}catch(_e2){}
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
    }catch(_e3){}
    if(storage.auto&&storage.channelId)setTimeout(function(){try{start();}catch(_e){}},2500);
    toast("VC247 2.2");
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
    function pushRow(lab,sub,fn){
      if(Forms&&Forms.FormRow)kids.push(React.createElement(Forms.FormRow,{label:lab,subLabel:sub,onPress:fn}));
    }
    if(Forms&&Forms.FormRow){
      pushRow("VC247 2.2",status,null);
      if(Forms.FormInput){
        kids.push(React.createElement(Forms.FormInput,{title:"Guild ID",value:String(storage.guildId||""),placeholder:"required",onChange:function(v){try{storage.guildId=String(v||"");}catch(_e){}}}));
        kids.push(React.createElement(Forms.FormInput,{title:"Channel ID",value:String(storage.channelId||""),placeholder:"voice channel id",onChange:function(v){try{storage.channelId=String(v||"");}catch(_e){}}}));
      }
      pushRow(storage.selfMute?"mute ON":"mute OFF",null,function(){toggle("selfMute","mute");});
      pushRow(storage.selfDeaf?"deaf ON":"deaf OFF",null,function(){toggle("selfDeaf","deaf");});
      pushRow(storage.selfVideo?"camera ON":"camera OFF",null,function(){toggle("selfVideo","camera");});
      pushRow(storage.selfStream?"stream ON":"stream OFF",null,function(){toggle("selfStream","stream");});
      pushRow(storage.aggressive?"aggressive ON":"aggressive OFF","faster keepalive",function(){storage.aggressive=!storage.aggressive;if(running)scheduleKeep();});
      pushRow(storage.dragLocal?"drag local ON":"drag local OFF","ON = also open phone VC UI",function(){storage.dragLocal=!storage.dragLocal;toast("drag="+!!storage.dragLocal);});
      pushRow(running?"STOP":"START",lastSendPath||"multi-path OP4",function(){if(running)stop();else start();});
      pushRow("Pulse now",null,function(){resolve();pulse("manual");toast(lastStatus);});
    }
    var body;
    if(Forms&&Forms.FormSection)body=React.createElement(Forms.FormSection,{title:"VC247"},kids);
    else body=React.createElement(React.Fragment,null,kids);
    if(RN&&RN.ScrollView){
      return React.createElement(RN.ScrollView,{style:{flex:1},contentContainerStyle:{paddingBottom:64,flexGrow:1},keyboardShouldPersistTaps:"handled",nestedScrollEnabled:true},body);
    }
    return body;
  }catch(e){log("Settings",String(e));}
  return null;
}
return{onLoad:onLoad,onUnload:onUnload,settings:Settings};
})()
