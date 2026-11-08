import {test,expect} from './fixtures';
import {readFile} from 'node:fs/promises';
test('tilläggets sididentifiering med simulerat Chrome-API',async({page})=>{
 await page.route('https://esplay.com/m/synthetic-extension-test',route=>route.fulfill({contentType:'text/html',body:'<h1>Syntetiskt tilläggstest</h1><a href="https://steamcommunity.com/profiles/76561198000000001">Synlig testspelare</a><a style="display:none" href="https://steamcommunity.com/profiles/76561198000000002">Dold</a>'}));
 await page.goto('https://esplay.com/m/synthetic-extension-test');
 await page.evaluate(()=>{(window as any).chrome={runtime:{onMessage:{addListener:(fn:any)=>{(window as any).testListener=fn;}}}};});
 await page.addScriptTag({content:await readFile('extension/dist/content.js','utf8')});
 const result=await page.evaluate(()=>new Promise<any>(resolve=>(window as any).testListener({type:'inspect'},null,resolve)));
 expect(result.match).toBe('synthetic-extension-test');expect(result.ids).toEqual(['76561198000000001']);
});
test('tilläggets dashboardknapp med simulerat Chrome-API',async({page})=>{
 await page.goto('/');
 await page.setContent(await readFile('extension/popup.html','utf8'));
 await page.evaluate(()=>{(window as any).chrome={runtime:{getURL:(path:string)=>"chrome-extension://synthetic/"+path},tabs:{query:async()=>[],create:(options:any)=>{(window as any).openedUrl=options.url;}}};});
 await page.addScriptTag({content:await readFile('extension/dist/popup.js','utf8')});
 await page.getByRole('button',{name:'Öppna scouting'}).click();
 expect(await page.evaluate(()=>(window as any).openedUrl)).toBe('chrome-extension://synthetic/dashboard.html');
});

test('inline scouting med stabilt metadata-ID och dynamisk omrendering',async({page})=>{
 const url='https://esplay.com/m/synthetic-lobby-test';
 const body='<main><h1>Syntetisk lobbyfixture</h1><div id="row" class="truncate pl-1 py-1"><div class="truncate"><div class="flex min-w-0"><a class="truncate" href="/u/VerifiedPlayer">VerifiedPlayer</a></div></div></div></main>';
 let mapId:number|null=5;
 await page.route(url,route=>route.fulfill({contentType:'text/html',body}));
 await page.route('https://esplay.com/api/match/get?id=synthetic-lobby-test',route=>route.fulfill({json:{map_id:mapId,users:[{id:123,username:'VerifiedPlayer',team:1}]}}));
 await page.goto(url);
 await page.evaluate(()=>{
  (window as any).lookups=[];
  (window as any).chrome={runtime:{lastError:null,onMessage:{addListener:(fn:any)=>{(window as any).testListener=fn;}},sendMessage:(message:any,callback:any)=>{
   if(message.type==='maps')callback({ok:true,data:{de_mirage:{esplay_id:5,name:'Mirage'}}});
   else{(window as any).lookups.push(message);callback({ok:true,data:message.map?{status:'insufficient',text:'Otillräcklig data',tags:[]}:{status:'waiting',text:'Inväntar kartval'}});}
  }}};
 });
 await page.addScriptTag({content:await readFile('extension/dist/content.js','utf8')});
 await expect(page.locator('.esplay-scout-inline')).toContainText('CT · Otillräcklig data');
 expect(await page.evaluate(()=>(window as any).lookups[0].player_id)).toBe('esplay:123');
 await page.evaluate(()=>{document.getElementById('row')!.innerHTML='<div class="truncate"><div class="flex min-w-0"><a class="truncate" href="/u/VerifiedPlayer">VerifiedPlayer</a></div></div>';});
 await expect(page.locator('.esplay-scout-inline')).toHaveCount(1);
 await expect(page.locator('.esplay-scout-inline')).toContainText('Otillräcklig data');
 mapId=null;
 await page.evaluate(()=>(window as any).testListener({type:'refresh',side:'t'},null,()=>{}));
 await expect(page.locator('.esplay-scout-inline')).toContainText('Inväntar kartval');
 await expect(page.locator('.esplay-scout-inline')).toHaveCount(1);
 await page.screenshot({path:'test-results/inline-scouting-fixture.png',fullPage:true});
});
