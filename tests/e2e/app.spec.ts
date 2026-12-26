import {test,expect} from './fixtures';
test('verklig demoimport visas som spelarprofil',async({page,request})=>{
 const demo=process.env.SCOUT_TEST_DEMO;
 test.skip(!demo,'Kräver legitimt lokalt demoprov');
 await page.goto('/#import');
 await page.getByLabel('Matchfil').setInputFiles(demo!);
 const importResponse=page.waitForResponse(r=>r.url().endsWith('/api/import/demo')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Importera och analysera'}).click();
 const response=await importResponse;
 expect(response.ok(), 'Demoimport returned HTTP '+response.status()).toBe(true);
 await expect(page.getByRole('status')).toContainText(/Import klar|Matchen finns redan/,{timeout:120000});
 const imported=await response.json();
 const data=await (await request.get('/api/matches/'+imported.match.id)).json();
 const players=(await (await request.get('/api/players')).json()).filter((p:any)=>data.data.players.some((v:any)=>v.id===p.id));
 expect(players.length).toBeGreaterThan(1);
 let candidate:{id:string;map:string;side:string}|undefined;
 for(const player of players){for(const side of ['ct','t']){const p=await (await request.get(`/api/players/${player.id}/profile?map=${player.maps[0]}&side=${side}`)).json();if(p.metrics.length){candidate={id:player.id,map:player.maps[0],side};break;}}if(candidate)break;}
 expect(candidate).toBeTruthy();
 await page.getByRole('button',{name:'Spelare',exact:true}).click();
 await page.getByPlaceholder('Sök namn eller Steam-ID').fill(candidate!.id);
 await page.getByRole('button').filter({hasText:candidate!.id}).click();
 await page.getByLabel('Sida',{exact:true}).selectOption(candidate!.side);
 await expect(page.locator('.metric').first()).toBeVisible();
 await expect(page.locator('.metric').first()).toContainText('mätbara rundor');
 await page.screenshot({path:'test-results/spelarprofil.png',fullPage:true});
});
test('navigation och tomfel',async({page})=>{await page.goto('/');await expect(page.getByRole('heading',{name:'Förbered nästa match.'})).toBeVisible();await page.getByRole('button',{name:'Lobbyscouting',exact:true}).click();await expect(page.getByRole('heading',{name:'Fem motståndare. Ett underlag.'})).toBeVisible();});
