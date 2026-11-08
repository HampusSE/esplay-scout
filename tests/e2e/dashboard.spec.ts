import {test,expect} from './fixtures';
import {readFile} from 'node:fs/promises';
test('dashboarden visar molnspelare och profiler utan lokal analystjänst',async({page})=>{
 await page.goto('/');
 await page.setContent(await readFile('extension/dashboard.html','utf8'));
 await page.evaluate(()=>{const w=window as any;w.calls=[];w.chrome={storage:{onChanged:{addListener:()=>{}}},runtime:{sendMessage:(m:any,cb:any)=>{w.calls.push(m);cb({ok:true,data:m.type==='connectionStatus'?{cloud:true,local:false}:m.type==='maps'?{de_mirage:{name:'Mirage'}}:m.type==='playerList'?{players:[{id:'76561198000000001',matches:4,maps:['de_mirage']}],next_cursor:null}:{status:'ready',text:'Window vid 20 s',matches:4,metrics:[{value:'Window',denominator:40,matches:4,sufficient:true}]}})}}};});
 await page.addScriptTag({content:await readFile('extension/dist/dashboard.js','utf8')});
 await expect(page.getByRole('status')).toContainText('Molndatabasen är ansluten');
 await expect(page.locator('#connect')).toBeHidden();
 await page.getByRole('button',{name:'76561198000000001'}).click();
 await expect(page.locator('#profile')).toContainText('Window vid 20 s');
 await expect(page.locator('#profile')).toContainText('40 rundor');
 expect(await page.evaluate(()=>(window as any).calls.some((m:any)=>m.type==='playerList'))).toBe(true);
});
test('dashboarden förklarar saknad anslutning och öppnar inte localhost',async({page})=>{
 await page.goto('/');await page.setContent(await readFile('extension/dashboard.html','utf8'));
 await page.evaluate(()=>{const w=window as any;w.opened=[];w.chrome={storage:{onChanged:{addListener:()=>{}}},tabs:{create:(o:any)=>w.opened.push(o.url)},runtime:{sendMessage:(_:any,cb:any)=>cb({ok:true,data:{cloud:false,local:false}})}};});
 await page.addScriptTag({content:await readFile('extension/dist/dashboard.js','utf8')});
 await expect(page.getByRole('status')).toContainText('Anslut Scout');
 await expect(page.getByLabel('Personlig anslutningsfil')).toBeVisible();
 await page.getByRole('button',{name:'Öppna lokal demoimport'}).click();
 await expect(page.getByRole('status')).toContainText('kräver att analystjänsten körs');
 expect(await page.evaluate(()=>(window as any).opened)).toEqual([]);
});
