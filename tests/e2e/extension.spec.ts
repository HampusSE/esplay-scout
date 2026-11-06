import {test,expect} from '@playwright/test';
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
 await page.evaluate(()=>{(window as any).chrome={tabs:{query:async()=>[],create:(options:any)=>{(window as any).openedUrl=options.url;}}};});
 await page.addScriptTag({content:await readFile('extension/dist/popup.js','utf8')});
 await page.getByRole('button',{name:'Öppna scouting'}).click();
 expect(await page.evaluate(()=>(window as any).openedUrl)).toBe('http://127.0.0.1:8000/?players=#lobby');
});
