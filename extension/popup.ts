export {};
const status=document.getElementById('status')!;
const open=(hash:string,ids:string[]=[])=>chrome.tabs.create({url:'http://127.0.0.1:8000/?players='+encodeURIComponent(ids.join(','))+'#'+hash});
let ids:string[]=[];
document.getElementById('open')!.addEventListener('click',()=>open('lobby',ids));
document.getElementById('import')!.addEventListener('click',()=>open('import'));
(async()=>{try{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!tab.id||!tab.url||!/^https:\/\/esplay\.com\/(m|l|lobby)\//.test(tab.url)){status.textContent='Öppna en Esplay-match eller lobby.';return;}
 // activeTab permits injection after an explicit toolbar action, including on pre-existing tabs.
 const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>({url:location.origin+location.pathname,ids:Array.from(new Set(Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(a=>a.getClientRects().length>0).map(a=>a.href.match(/^https:\/\/steamcommunity\.com\/profiles\/(\d{17})(?:\/|$)/)?.[1]).filter((id):id is string=>!!id)))} )});
 ids=results[0]?.result?.ids||[];status.textContent='Esplay-sida identifierad.';document.getElementById('match')!.textContent=results[0]?.result?.url||'';
 const panel=document.getElementById('players')!;
 panel.textContent=ids.length?`${ids.length} synliga Steam-ID:n. Välj själv vilka fem som är motståndare i dashboarden.`:'Inga stabila Steam-ID:n synliga. Ange motståndarna manuellt.';
 if(ids.length){try{const response=await fetch('http://127.0.0.1:8000/api/players');if(!response.ok)throw Error();const known=await response.json() as {id:string;name:string;maps:string[];matches:number}[];
 for(const id of ids){const p=known.find(p=>p.id===id);const line=document.createElement('small');line.textContent=p?`${p.name}: ${p.matches} matcher · ${p.maps.join(', ')}`:`${id}: saknar underlag`;panel.append(line);}
 }catch{panel.append(document.createTextNode(' Starta den lokala backendservern för att se sparat underlag.'));}}
 }catch{status.textContent='Sidan kunde inte läsas. Ladda om Esplay och försök igen.';}})();
