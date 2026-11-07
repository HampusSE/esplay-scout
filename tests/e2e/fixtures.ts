import {test as base,expect} from '@playwright/test';
export {expect};
export const test=base.extend({
 page:async({page},use)=>{
  // Simulated lobbies must never query a real account endpoint.
  await page.route('https://esplay.com/api/user/me*',route=>route.fulfill({status:401,json:{error:'synthetic_anonymous'}}));
  await use(page);
 }
});
