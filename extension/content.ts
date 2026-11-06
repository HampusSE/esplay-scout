import tokens from '../shared/design.css';
type User={id:number;username:string;team?:number};
type Meta={map_id?:number;users:User[]};
type Scout={status:string;text:string};
let metadata:Meta|null=null,lastMetadata=0,currentPath='',side='ct';
let maps:Record<string,{esplay_id:number;name:string}>={};
const cache=new Map<string,{at:number;data:Scout}>();
function visible(element:Element){return element.getClientRects().length>0;}
function inspect(){return {url:location.origin+location.pathname,match:location.pathname.match(/^\/m\/([A-Za-z0-9_-]+)/)?.[1]||null,ids:Array.from(new Set(Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(visible).map(a=>a.href.match(/^https:\/\/steamcommunity\.com\/profiles\/(\d{17})(?:\/|$)/)?.[1]).filter((id):id is string=>!!id))),mode:location.pathname.endsWith('/replay')?'replay':'page'};}
function send<T>(message:unknown):Promise<T>{return new Promise((resolve,reject)=>{if(!chrome.runtime.sendMessage){reject(Error());return;}chrome.runtime.sendMessage(message,response=>{if(chrome.runtime.lastError||!response?.ok){reject(Error('Databasen kunde inte nås'));return;}resolve(response.data);});});}
async function getScout(id:string,map:string|undefined){const key=[id,map,side].join('|'),previous=cache.get(key);if(previous&&Date.now()-previous.at<30000)return previous.data;const data=await send<Scout>({type:'scout',player_id:id,map,side});cache.set(key,{at:Date.now(),data});return data;}
function place(anchor:HTMLAnchorElement,result:Scout,map:string|undefined){const container=anchor.parentElement?.parentElement;if(!container)return;let host=container.querySelector<HTMLElement>(':scope > .esplay-scout-inline');if(!host){host=document.createElement('span');host.className='esplay-scout-inline';host.style.cssText='display:block;max-width:260px;white-space:normal;line-height:1.4;margin-top:3px';host.attachShadow({mode:'open'});container.append(host);}const root=host.shadowRoot!;let label=root.querySelector('span');if(!label){const style=document.createElement('style');style.textContent=tokens+':host{display:block}span{font:10px/1.5 Inter,system-ui,sans-serif;color:var(--muted);display:block}span[data-state="ready"]{color:var(--accent)}';root.append(style);label=document.createElement('span');root.append(label);}const text=(map?side.toUpperCase()+' · ':'')+result.text;if(label.textContent!==text)label.textContent=text;label.dataset.state=result.status;label.title=map?maps[map]?.name||'Scouting':'Inväntar kartval';}
let running=false;
async function refresh(force=false){if(running)return;const match=inspect().match;if(!match||location.pathname.endsWith('/replay'))return;running=true;const requestedSide=side;try{
 if(currentPath!==location.pathname){currentPath=location.pathname;metadata=null;lastMetadata=0;cache.clear();document.querySelectorAll('.esplay-scout-inline').forEach(el=>el.remove());}
 if(!Object.keys(maps).length)maps=await send({type:'maps'});
 if(force||!metadata||Date.now()-lastMetadata>30000){const response=await fetch('/api/match/get?id='+encodeURIComponent(match),{credentials:'same-origin',signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('Matchmetadata saknas');const data=await response.json();metadata={map_id:data.map_id,users:Array.isArray(data.users)?data.users.map((u:User)=>({id:u.id,username:u.username,team:u.team})):[]};lastMetadata=Date.now();}
 const meta=metadata!;const map=Object.entries(maps).find(([,m])=>m.esplay_id===meta.map_id)?.[0];
 // Actual observed Esplay scoreboard selector. A profile slug only locates the row;
 // the database lookup always uses the stable ID in that match's authorized metadata.
 const anchors=Array.from(document.querySelectorAll<HTMLAnchorElement>('a.truncate[href^="/u/"]')).filter(a=>visible(a)&&a.textContent?.trim()).filter(a=>!a.classList.contains('pointer-events-auto'));
 await Promise.all(anchors.slice(0,20).map(async anchor=>{const slug=decodeURIComponent(new URL(anchor.href).pathname.slice(3));const user=meta.users.find(u=>u.username===slug);if(!user||!Number.isSafeInteger(user.id))return;try{const data=await getScout('esplay:'+user.id,map);if(anchor.isConnected&&currentPath===location.pathname&&side===requestedSide&&decodeURIComponent(new URL(anchor.href).pathname.slice(3))===user.username)place(anchor,data,map);}catch{if(side===requestedSide)place(anchor,{status:'offline',text:'Scoutingdatabasen är offline'},map);}}));
 }catch{/* A blocked metadata endpoint must never trigger guessed identities or map selection. */}finally{running=false;if(side!==requestedSide)void refresh(true);}}
chrome.runtime.onMessage.addListener((message,_sender,reply)=>{if(message?.type==='inspect')reply(inspect());if(message?.type==='refresh'){side=message.side==='t'?'t':'ct';void refresh(true);reply({ok:true});}});
let pending:ReturnType<typeof setTimeout>|undefined;
const observer=new MutationObserver(records=>{if(records.every(r=>(r.target as Element).closest?.('.esplay-scout-inline')))return;clearTimeout(pending);pending=setTimeout(()=>void refresh(),250);});
if(document.body)observer.observe(document.body,{subtree:true,childList:true});
setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000);
void refresh();
