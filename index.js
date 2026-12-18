(()=>{
/**
 * VC247 2.1.0 by sy — Endcord only.
 * fade voice.py: gateway OP 4 presence stay only — never selectVoiceChannel by default.
 * Auto-resolve guild_id from ChannelStore (required for guild VCs).
 * self_mute / self_deaf / self_video / self_stream (fade selfcamera/selfstream).
 * Keepalive while app lives; killing Endcord ends the process (external bot for true offline 24/7).
 */
var storage=vendetta.plugin.storage,logger=vendetta.logger,metro=vendetta.metro,ui=vendetta.ui||{};
function log(){try{var a=["[VC247]"];for(var i=0;i<arguments.length;i++)a.push(arguments[i]);if(logger&&logger.log)logger.log.apply(logger,a);}catch(_e){}}
function toast(m){try{if(ui.toasts&&ui.toasts.showToast)ui.toasts.showToast(String(m));}catch(_e){}log("toast:",m);}
function fbp(){try{if(metro.findByProps)return metro.findByProps.apply(metro,arguments);}catch(_e){}return null;}
function fbs(n){try{if(metro.findByStoreName)return metro.findByStoreName(n);}catch(_e){}return null;}

var M={React:null,RN:null,Forms:null,GatewayStore:null,Dispatcher:null,Voice:null,ChannelStore:null,GuildStore:null};
var running=false,timer=null,watchTimer=null,lastStatus="idle",lastPulse=0,pulseCount=0,unsubs=[];
var KEEP_FG_MS=35000,KEEP_BG_MS=15000,WATCH_MS=18000;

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
  try{M.ChannelStore=fbs("ChannelStore")||fbp("getChannel","getMutableGuildChannelsForGuild")||fbp("getChannel");}catch(_e7){}
  try{M.GuildStore=fbs("GuildStore")||fbp("getGuild");}catch(_e8){}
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

function sendJson(obj){
  try{
    resolve();
    var store=M.GatewayStore;if(!store)return false;
    var sock=typeof store.getSocket==="function"?store.getSocket():null;
    if(!sock)return false;
    var raw=JSON.stringify(obj);
    if(typeof sock.send==="function"){sock.send(raw);return true;}
    var ws=sock.webSocket||sock._ws||sock.ws;
    if(ws&&typeof ws.send==="function"){ws.send(raw);return true;}
  }catch(e){log("sendJson",String(e));}
  return false;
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
  var ok=sendJson({op:4,d:d});
  if(ok)log("op4",cid||"leave","g="+gid,"m="+!!storage.selfMute,"d="+!!storage.selfDeaf,"cam="+!!storage.selfVideo,"stream="+!!storage.selfStream);
  /* dragLocal ONLY if user explicitly enabled — never default */
  if(cid&&storage.dragLocal===true){
    try{
      var sel=fbp("selectVoiceChannel");
      if(sel&&typeof sel.selectVoiceChannel==="function")sel.selectVoiceChannel(cid);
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
  if(!g){lastStatus="need guild id (auto-resolve failed)";toast("set Guild ID — required for this channel");return false;}
  var ok=presenceJoin(c,g);
  lastPulse=Date.now();pulseCount++;
  lastStatus=(ok?"in "+c+" · g "+g:"op4 fail")+" · #"+pulseCount+(reason?" · "+reason:"");
  return ok;
}

function scheduleKeep(){
  try{if(timer)clearInterval(timer);}catch(_e){}
  var ms=storage.aggressive?KEEP_BG_MS:KEEP_FG_MS;
  timer=setInterval(function(){try{if(running)pulse("keep");}catch(e){log("keep",String(e));}},ms);
}
function startWatch(){
  try{if(watchTimer)clearInterval(watchTimer);}catch(_e){}
  watchTimer=setInterval(function(){
    if(!running)return;
    try{pulse("watch");}catch(e){log("watch",String(e));}
  },WATCH_MS);
}

function start(){
  ensure();resolve();
  var c=String(storage.channelId||"").trim();
  if(!c){toast("set channel id");return;}
  var g=resolveGuildId(c);
  if(!g){toast("set Guild ID (channel not in cache)");return;}
  running=true;
  try{storage.auto=true;}catch(_e){}
  pulseCount=0;
  if(!pulse("start")){running=false;toast("op4 failed — gateway?");return;}
  scheduleKeep();startWatch();
  toast("VC247 · gateway only · "+c);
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
          if(state==="active"){scheduleKeep();setTimeout(function(){pulse("fg");},400);}
          else if(state==="background"||state==="inactive"){scheduleKeep();setTimeout(function(){pulse("bg");},300);}
        });
        if(sub&&sub.remove)unsubs.push(function(){try{sub.remove();}catch(_e){}});
      }
    }catch(_e3){}
    if(storage.auto&&storage.channelId)setTimeout(function(){try{start();}catch(_e){}},2500);
    toast("VC247 2.1 · gateway OP4");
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
    if(Forms&&Forms.FormRow){
      try{
        var kids=[];
        kids.push(React.createElement(Forms.FormRow,{label:"VC247 2.1",subLabel:status}));
        kids.push(React.createElement(Forms.FormRow,{label:"Gateway only",subLabel:"does NOT open local VC UI"}));
        if(Forms.FormInput){
          kids.push(React.createElement(Forms.FormInput,{title:"Guild ID (auto if channel cached)",value:String(storage.guildId||""),placeholder:"required for guild VC",onChange:function(v){try{storage.guildId=String(v||"");}catch(_e){}}}));
          kids.push(React.createElement(Forms.FormInput,{title:"Channel ID",value:String(storage.channelId||""),placeholder:"voice channel snowflake",onChange:function(v){try{storage.channelId=String(v||"");}catch(_e){}}}));
        }
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfMute?"self_mute ON":"self_mute OFF",onPress:function(){toggle("selfMute","mute");}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfDeaf?"self_deaf ON":"self_deaf OFF",onPress:function(){toggle("selfDeaf","deaf");}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfVideo?"self_video (camera) ON":"self_video OFF",onPress:function(){toggle("selfVideo","camera");}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfStream?"self_stream ON":"self_stream OFF",onPress:function(){toggle("selfStream","stream");}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.aggressive?"aggressive keep ON":"aggressive keep OFF",subLabel:"faster OP4 while backgrounded",onPress:function(){storage.aggressive=!storage.aggressive;if(running)scheduleKeep();toast("agg="+!!storage.aggressive);}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.dragLocal?"drag local UI ON (not recommended)":"drag local UI OFF",subLabel:"ON pulls your phone UI into the VC",onPress:function(){storage.dragLocal=!storage.dragLocal;toast("drag="+!!storage.dragLocal);}}));
        kids.push(React.createElement(Forms.FormRow,{label:running?"STOP":"START (gateway OP4)",onPress:function(){if(running)stop();else start();}}));
        kids.push(React.createElement(Forms.FormRow,{label:"Pulse now",onPress:function(){resolve();pulse("manual");toast(lastStatus);}}));
        var body=Forms.FormSection?React.createElement(Forms.FormSection,{title:"VC247"},kids):React.createElement(React.Fragment,null,kids);
        if(RN&&RN.ScrollView)return React.createElement(RN.ScrollView,{style:{flex:1},contentContainerStyle:{paddingBottom:48},keyboardShouldPersistTaps:"handled",nestedScrollEnabled:true},body);
        return body;
      }catch(e){log("forms",String(e));}
    }
    if(RN&&RN.Text){
      var Scroll=RN.ScrollView||RN.View,Touch=RN.TouchableOpacity||RN.Pressable||RN.View,TI=RN.TextInput,rows=[];
      rows.push(React.createElement(RN.Text,{key:"t",style:{color:"#fff",fontSize:18,margin:16,fontWeight:"700"}},"VC247 2.1"));
      rows.push(React.createElement(RN.Text,{key:"s",style:{color:"#888",marginHorizontal:16}},status));
      if(TI){
        rows.push(React.createElement(TI,{key:"g",value:String(storage.guildId||""),placeholder:"Guild ID",placeholderTextColor:"#666",onChangeText:function(v){storage.guildId=v;},style:{color:"#fff",backgroundColor:"#1e1f22",margin:16,borderRadius:8,padding:12}}));
        rows.push(React.createElement(TI,{key:"c",value:String(storage.channelId||""),placeholder:"Channel ID",placeholderTextColor:"#666",onChangeText:function(v){storage.channelId=v;},style:{color:"#fff",backgroundColor:"#1e1f22",marginHorizontal:16,borderRadius:8,padding:12}}));
      }
      rows.push(React.createElement(Touch,{key:"go",onPress:function(){if(running)stop();else start();},style:{padding:14,backgroundColor:running?"#ED4245":"#5865F2",margin:16,borderRadius:8}},
        React.createElement(RN.Text,{style:{color:"#fff",textAlign:"center",fontWeight:"700"}},running?"STOP":"START")));
      return React.createElement(Scroll,{style:{flex:1},contentContainerStyle:{paddingBottom:48},keyboardShouldPersistTaps:"handled"},rows);
    }
  }catch(e){log("Settings",String(e));}
  return null;
}
return{onLoad:onLoad,onUnload:onUnload,settings:Settings};
})()
