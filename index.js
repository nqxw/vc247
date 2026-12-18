(()=>{
/**
 * VC247 1.0.0 by sy — Endcord only.
 * fade cogs/voice.py vc247 — stay in voice via gateway OP 4 + selectVoiceChannel.
 */
var storage=vendetta.plugin.storage,logger=vendetta.logger,metro=vendetta.metro,ui=vendetta.ui||{};
function log(){try{var a=["[VC247]"];for(var i=0;i<arguments.length;i++)a.push(arguments[i]);if(logger&&logger.log)logger.log.apply(logger,a);}catch(_e){}}
function toast(m){try{if(ui.toasts&&ui.toasts.showToast)ui.toasts.showToast(String(m));}catch(_e){}log("toast:",m);}
function fbp(){try{if(metro.findByProps)return metro.findByProps.apply(metro,arguments);}catch(_e){}return null;}
function fbs(n){try{if(metro.findByStoreName)return metro.findByStoreName(n);}catch(_e){}return null;}

var M={React:null,RN:null,Forms:null,GatewayStore:null,Dispatcher:null,Voice:null,ChannelActions:null};
var running=false,timer=null,lastStatus="idle",keepMs=45000,unsubs=[];

function ensure(){
  try{
    if(typeof storage.guildId!=="string")storage.guildId="";
    if(typeof storage.channelId!=="string")storage.channelId="";
    if(typeof storage.selfMute!=="boolean")storage.selfMute=true;
    if(typeof storage.selfDeaf!=="boolean")storage.selfDeaf=true;
    if(typeof storage.auto!=="boolean")storage.auto=false;
  }catch(_e){}
}
function resolve(){
  try{M.React=(metro.common&&metro.common.React)||fbp("useState","createElement");}catch(_e){}
  try{M.RN=(ui.components&&ui.components.General)||(metro.common&&metro.common.ReactNative)||fbp("View","Text","ScrollView");}catch(_e2){}
  try{M.Forms=(ui.components&&ui.components.Forms)||fbp("FormSection","FormRow")||fbp("FormRow");}catch(_e3){}
  try{M.GatewayStore=fbs("GatewayConnectionStore")||fbs("GatewaySocketStore")||fbp("getSocket");}catch(_e4){}
  try{M.Dispatcher=(metro.common&&metro.common.FluxDispatcher)||fbp("subscribe","dispatch");}catch(_e5){}
  try{M.Voice=fbp("selectVoiceChannel","getVoiceChannelId")||fbp("selectVoiceChannel");}catch(_e6){}
  try{M.ChannelActions=fbp("selectChannel","selectVoiceChannel")||fbp("selectVoiceChannel");}catch(_e7){}
}

function sendOp4(guildId,channelId,mute,deaf){
  var d={guild_id:guildId?String(guildId):null,channel_id:channelId?String(channelId):null,self_mute:!!mute,self_deaf:!!deaf,self_video:false};
  try{if(channelId&&M.Voice&&typeof M.Voice.selectVoiceChannel==="function")M.Voice.selectVoiceChannel(String(channelId));}catch(e){log("Voice",String(e));}
  try{if(channelId&&M.ChannelActions&&typeof M.ChannelActions.selectVoiceChannel==="function")M.ChannelActions.selectVoiceChannel(String(channelId));}catch(e2){log("CA",String(e2));}
  try{
    var store=M.GatewayStore,sock=null;
    if(store&&typeof store.getSocket==="function")sock=store.getSocket();
    if(sock&&typeof sock.send==="function"){sock.send(JSON.stringify({op:4,d:d}));log("op4 sock",channelId);return true;}
    if(sock){var ws=sock.webSocket||sock._ws||sock.ws;if(ws&&typeof ws.send==="function"){ws.send(JSON.stringify({op:4,d:d}));log("op4 ws",channelId);return true;}}
  }catch(e3){log("op4",String(e3));}
  return false;
}
function leaveVC(){sendOp4(String(storage.guildId||"")||null,null,true,true);lastStatus="left";}
function pulse(){
  if(!running)return;
  var g=String(storage.guildId||"").trim(),c=String(storage.channelId||"").trim();
  if(!c){lastStatus="need channel id";return;}
  lastStatus=sendOp4(g||null,c,!!storage.selfMute,!!storage.selfDeaf)?("in "+c):("op4 fail · "+c);
}
function start(){
  ensure();resolve();
  var c=String(storage.channelId||"").trim();
  if(!c){toast("set channel id");return;}
  running=true;try{storage.auto=true;}catch(_e){}
  pulse();
  try{if(timer)clearInterval(timer);}catch(_e2){}
  timer=setInterval(function(){try{pulse();}catch(e){log(String(e));}},keepMs);
  toast("VC247 on · "+c);lastStatus="running · "+c;
}
function stop(){
  running=false;try{if(timer){clearInterval(timer);timer=null;}}catch(_e){}
  try{storage.auto=false;}catch(_e2){}
  try{leaveVC();}catch(_e3){}
  lastStatus="stopped";toast("VC247 off");
}
function onLoad(){
  try{
    ensure();resolve();
    if(M.Dispatcher&&typeof M.Dispatcher.subscribe==="function"){
      try{var u=M.Dispatcher.subscribe("VOICE_STATE_UPDATE",function(){if(running)setTimeout(function(){try{pulse();}catch(_e){}},1500);});if(typeof u==="function")unsubs.push(u);}catch(_e){}
      try{var u2=M.Dispatcher.subscribe("CONNECTION_OPEN",function(){if(running)setTimeout(function(){try{pulse();}catch(_e){}},2000);});if(typeof u2==="function")unsubs.push(u2);}catch(_e2){}
    }
    if(storage.auto&&storage.channelId)setTimeout(function(){try{start();}catch(_e){}},3500);
    toast("VC247 1.0");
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
        kids.push(React.createElement(Forms.FormRow,{label:"VC247 1.0",subLabel:status}));
        if(Forms.FormInput){
          kids.push(React.createElement(Forms.FormInput,{title:"Guild ID (optional)",value:String(storage.guildId||""),placeholder:"guild snowflake",onChange:function(v){try{storage.guildId=String(v||"");}catch(_e){}}}));
          kids.push(React.createElement(Forms.FormInput,{title:"Channel ID (required)",value:String(storage.channelId||""),placeholder:"voice channel id",onChange:function(v){try{storage.channelId=String(v||"");}catch(_e){}}}));
        }
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfMute?"self_mute ON":"self_mute OFF",onPress:function(){storage.selfMute=!storage.selfMute;}}));
        kids.push(React.createElement(Forms.FormRow,{label:storage.selfDeaf?"self_deaf ON":"self_deaf OFF",onPress:function(){storage.selfDeaf=!storage.selfDeaf;}}));
        kids.push(React.createElement(Forms.FormRow,{label:running?"STOP":"START VC247",subLabel:"gateway OP 4",onPress:function(){if(running)stop();else start();}}));
        kids.push(React.createElement(Forms.FormRow,{label:"Pulse now",onPress:function(){resolve();pulse();toast(lastStatus);}}));
        var body=Forms.FormSection?React.createElement(Forms.FormSection,{title:"VC247"},kids):React.createElement(React.Fragment,null,kids);
        if(RN&&RN.ScrollView)return React.createElement(RN.ScrollView,{style:{flex:1},contentContainerStyle:{paddingBottom:48},keyboardShouldPersistTaps:"handled",nestedScrollEnabled:true},body);
        return body;
      }catch(e){log("forms",String(e));}
    }
    if(RN&&RN.Text){
      try{
        var Scroll=RN.ScrollView||RN.View,Touch=RN.TouchableOpacity||RN.Pressable||RN.View,TI=RN.TextInput,rows=[];
        rows.push(React.createElement(RN.Text,{key:"t",style:{color:"#fff",fontSize:18,margin:16,fontWeight:"700"}},"VC247 1.0"));
        rows.push(React.createElement(RN.Text,{key:"s",style:{color:"#888",marginHorizontal:16}},status));
        if(TI){
          rows.push(React.createElement(TI,{key:"g",value:String(storage.guildId||""),placeholder:"Guild ID",placeholderTextColor:"#666",onChangeText:function(v){storage.guildId=v;},style:{color:"#fff",backgroundColor:"#1e1f22",margin:16,borderRadius:8,padding:12}}));
          rows.push(React.createElement(TI,{key:"c",value:String(storage.channelId||""),placeholder:"Channel ID",placeholderTextColor:"#666",onChangeText:function(v){storage.channelId=v;},style:{color:"#fff",backgroundColor:"#1e1f22",marginHorizontal:16,borderRadius:8,padding:12}}));
        }
        rows.push(React.createElement(Touch,{key:"go",onPress:function(){if(running)stop();else start();},style:{padding:14,backgroundColor:running?"#ED4245":"#5865F2",margin:16,borderRadius:8}},
          React.createElement(RN.Text,{style:{color:"#fff",textAlign:"center",fontWeight:"700"}},running?"STOP":"START")));
        return React.createElement(Scroll,{style:{flex:1},contentContainerStyle:{paddingBottom:48},keyboardShouldPersistTaps:"handled"},rows);
      }catch(e){log("rn",String(e));}
    }
  }catch(e){log("Settings",String(e));}
  return null;
}
return{onLoad:onLoad,onUnload:onUnload,settings:Settings};
})()
