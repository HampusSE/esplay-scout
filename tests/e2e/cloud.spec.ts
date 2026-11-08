import { test,expect } from "./fixtures";
import {readFile} from "node:fs/promises";

test("tillägget samlar lobbyuppslag och läser molnet när lokal analys saknas",async({page})=>{
 const origin="https://esplay-scout-shared.seeberghampus.workers.dev";
 let calls=0;
 await page.goto('/');
 await page.route('http://127.0.0.1:8000/api/**',r=>r.abort('connectionrefused'));
 await page.route(origin+'/v1/scouting*',async r=>{
  calls++;const ids=new URL(r.request().url()).searchParams.get('ids')!.split(',');
  expect(r.request().headers().authorization).toBe('Bearer synthetic-reader-token-for-test');
  await r.fulfill({json:{profiles:Object.fromEntries(ids.map(id=>[id,{status:'ready',text:'Window vid 20 s',tags:['Window vid 20 s']}]))}});
 });
 await page.evaluate(origin=>{
  const w=window as any;
  w.chrome={storage:{onChanged:{addListener:()=>{}},local:{get:async()=>({scoutCloudConnection:{service_url:origin,token:'synthetic-reader-token-for-test',scope:'read'}})}},
   runtime:{onMessage:{addListener:(fn:any)=>{w.backgroundListener=fn}},onInstalled:{addListener:()=>{}}},tabs:{onRemoved:{addListener:()=>{}}}};
 },origin);
 await page.addScriptTag({content:await readFile('extension/dist/background.js','utf8')});
 const replies=await page.evaluate(async()=>{
  const w=window as any;
  return Promise.all(Array.from({length:10},(_,i)=>new Promise(resolve=>w.backgroundListener({type:'scout',player_id:'esplay:'+i,map:'de_mirage',side:'ct'},{tab:{id:1}},resolve))));
 });
 expect(replies.every((r:any)=>r.ok&&r.data.status==='ready')).toBe(true);
 expect(calls).toBe(1);
 const cached=await page.evaluate(()=>new Promise(resolve=>(window as any).backgroundListener({type:'scout',player_id:'esplay:0',map:'de_mirage',side:'ct'},{tab:{id:1}},resolve)));
 expect((cached as any).ok).toBe(true);expect(calls).toBe(1);
 await page.evaluate(()=>new Promise(resolve=>(window as any).backgroundListener({type:'clearScoutCache'},{tab:{id:1}},resolve)));
 await page.evaluate(()=>new Promise(resolve=>(window as any).backgroundListener({type:'scout',player_id:'esplay:0',map:'de_mirage',side:'ct'},{tab:{id:1}},resolve)));
 expect(calls).toBe(2);

});

test('ny butikinstallation visar anslutningsbehov och återhämtar lobbyn utan omladdning',async({page})=>{
 const url='https://esplay.com/m/scout-no-local',origin='https://esplay-scout-shared.seeberghampus.workers.dev';
 await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<main><div class="truncate pl-1 py-1"><div><div><a class="truncate" href="/u/Player">Player</a></div></div></div></main>'}));
 await page.route('https://esplay.com/api/match/get*',r=>r.fulfill({json:{map_id:5,users:[{id:123,username:'Player',team:1}]}}));
 await page.route('http://127.0.0.1:8000/api/**',r=>r.abort('connectionrefused'));
 await page.route(origin+'/v1/scouting*',r=>r.fulfill({json:{profiles:{'esplay:123':{status:'ready',text:'Window vid 20 s',tags:['Window vid 20 s'],matches:4}}}}));
 await page.goto(url);
 await page.evaluate(()=>{const w=window as any;w.saved={};w.listeners=[];w.chrome={storage:{local:{get:async()=>w.saved},onChanged:{addListener:(f:any)=>w.listeners.push(f)}},runtime:{onInstalled:{addListener:()=>{}},onMessage:{addListener:(fn:any)=>{if(!w.bg)w.bg=fn;}},sendMessage:(m:any,cb:any)=>w.bg(m,{tab:{id:1}},cb)},tabs:{onRemoved:{addListener:()=>{}}}};});
 await page.addScriptTag({content:await readFile('extension/dist/background.js','utf8')});
 await page.addScriptTag({content:await readFile('extension/dist/content.js','utf8')});
 await expect(page.locator('.esplay-scout-inline')).toContainText('Anslut Scout');
 await page.evaluate(origin=>{const w=window as any,c={service_url:origin,scope:'read',token:'synthetic-reader-token-for-test'};w.saved.scoutCloudConnection=c;for(const f of w.listeners)f({scoutCloudConnection:{newValue:c}},'local');},origin);
 await expect(page.locator('.esplay-scout-inline')).toContainText('Window vid 20 s');
 expect(page.url()).toBe(url);
});
