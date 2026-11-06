import {test,expect} from '@playwright/test';
test('verklig demoimport visas som spelarprofil',async({page,request})=>{
 const demo=process.env.SCOUT_TEST_DEMO;
 test.skip(!demo,'Kräver legitimt lokalt demoprov');
 await page.goto('/#import');
 await page.getByLabel('Matchfil').setInputFiles(demo!);
 await page.getByRole('button',{name:'Importera och analysera'}).click();
 await expect(page.getByRole('status')).toContainText(/Import klar|Matchen finns redan/,{timeout:120000});
 const players=await (await request.get('/api/players')).json();
 expect(players.length).toBeGreaterThan(1);
 await page.getByRole('button',{name:'Spelare',exact:true}).click();
 await page.getByPlaceholder('Sök namn eller Steam-ID').fill(players[0].id);
 await page.getByRole('button').filter({hasText:players[0].id}).click();
 await expect(page.locator('.metric').first()).toBeVisible();
 await expect(page.locator('.metric').first()).toContainText('mätbara rundor');
});
test('navigation och tomfel',async({page})=>{await page.goto('/');await expect(page.getByRole('heading',{name:'Försprånget börjar här.'})).toBeVisible();await page.getByRole('button',{name:'Lobbyscouting',exact:true}).click();await expect(page.getByRole('heading',{name:'Fem motståndare. Ett underlag.'})).toBeVisible();});
