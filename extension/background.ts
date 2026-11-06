const base='http://127.0.0.1:8000/api';
chrome.runtime.onMessage.addListener((message,_sender,reply)=>{
 if(message?.type!=='scout'&&message?.type!=='maps')return;
 let path='/maps';
 if(message.type==='scout'){
  if(!/^(esplay:\d{1,12}|\d{17})$/.test(message.player_id)){reply({ok:false});return;}
  const query=new URLSearchParams({player_id:message.player_id,side:message.side==='t'?'t':'ct'});
  if(message.map&&/^[\w:.-]{1,80}$/.test(message.map))query.set('map',message.map);
  path='/scouting?'+query.toString();
 }
 fetch(base+path,{credentials:'omit',signal:AbortSignal.timeout(5000)}).then(async response=>{if(!response.ok)throw Error();reply({ok:true,data:await response.json()});}).catch(()=>reply({ok:false}));
 return true;
});
