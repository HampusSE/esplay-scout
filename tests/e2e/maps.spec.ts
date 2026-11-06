import {test,expect} from '@playwright/test';
test('kartbibliotek visar lokala radarbilder och växlar namn',async({page,request})=>{
 const maps=await (await request.get('/api/maps')).json();
 expect(Object.keys(maps)).toHaveLength(51);
 for(const map of Object.values(maps) as any[]){if(!map.image){expect(map.radar_status).toBe('blocked');continue;}const asset=await request.get(map.image);expect(asset.status()).toBe(200);expect(asset.headers()['content-type']).toMatch(/image\/(svg\+xml|png)/);}
 await page.goto('/#matches');
 const library=page.locator('.map-library');
 await expect(library.getByRole('img',{name:'Kalibrerad radar: Mirage'})).toBeVisible();
 await library.getByLabel('Namn',{exact:true}).check();
 await expect(library.locator('.radar-callout').first()).toBeVisible();
 await library.getByLabel('Namn',{exact:true}).uncheck();
 await expect(library.locator('.radar-callout')).toHaveCount(0);
 await library.getByLabel('Visa karta').selectOption('de_nuke');
 await library.getByLabel('Våningsplan').selectOption('lower');
 if(maps.de_nuke.layers.find((l:any)=>l.id==='lower').image)await expect(library.getByRole('img',{name:'Kalibrerad radar: Nuke'})).toBeVisible();else await expect(library.getByText('Radarbild saknas för nedre plan.')).toBeVisible();
});
test('matchens verkliga punkter visas på kalibrerad radar',async({page,request})=>{
 const maps=await (await request.get('/api/maps')).json();
 await page.goto('/#matches');
 await page.locator('.match-row').first().click();
 const radar=page.getByRole('img',{name:'Kalibrerad radar: Mirage'}).first();
 await expect(radar).toBeVisible();
 await expect(radar.locator('image')).toHaveAttribute('href',maps.de_mirage.image);
 await expect(radar.locator('g title').first()).toBeAttached();
 await page.screenshot({path:'test-results/matchradar.png',fullPage:true});
});
