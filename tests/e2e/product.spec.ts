import {test,expect} from '@playwright/test';
test('inga tekniska positionsnamn på desktop eller mobil',async({page,request})=>{
 const players=await (await request.get('/api/players')).json();
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});await page.goto('/#players');
  await page.getByPlaceholder('Sök namn eller Steam-ID').fill(players[0].id);
  await page.getByRole('button').filter({hasText:players[0].id}).click();
  await expect(page.locator('.profile-heading')).toBeVisible();
  if(await page.locator('.metric').count()===0){await page.getByLabel('Sida',{exact:true}).selectOption('t');await expect(page.locator('.metric').first()).toBeVisible();}
  if(await page.locator('.metric').first().getAttribute('open')===null)await page.locator('.metric summary').first().click();
  await expect(page.locator('body')).not.toContainText(/Världscell|Radarcell|Okänt område/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:`test-results/after-${width}.png`,fullPage:true});
 }
});
test('samtliga sidor fungerar på mobil och har inget sidspill',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 for(const hash of ['dashboard','players','matches','lobby','import']){
  await page.goto('/#'+hash);await expect(page.locator('h1')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 }
});
