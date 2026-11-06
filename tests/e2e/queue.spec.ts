import {test,expect} from '@playwright/test';
test('importkön visar tillståndsgräns, sparar inställningar och hanterar filimport',async({page})=>{
 const state={jobs:[{match_id:'Synthetic123',map:'de_mirage',status:'waiting_file',reason:'provider_permission_required',attempts:0,result_id:null}],options:{concurrency:1,paused:false},storage:{bytes:0,files:0},provider:{status:'permission_required',automatic_downloads:false,quota_remaining:null}};
 await page.route('**/api/pipeline',r=>r.fulfill({json:state}));
 await page.route('**/api/pipeline/options',async r=>{Object.assign(state.options,r.request().postDataJSON());await r.fulfill({json:state.options});});
 await page.route('**/api/pipeline/jobs/Synthetic123/file',r=>{state.jobs[0].status='complete';state.jobs[0].reason='';return r.fulfill({json:state.jobs[0]});});
 await page.goto('/#queue');await expect(page.getByRole('heading',{name:'Din importkö.'})).toBeVisible();await expect(page.getByText('Automatisk hämtning från Esplay inväntar skriftligt tillstånd.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Pausa kön',exact:true}).click();await expect(page.getByRole('button',{name:'Återuppta kön',exact:true})).toBeVisible();
 await page.getByLabel('Antal samtidiga analyser').selectOption('2');expect(state.options.concurrency).toBe(2);
 await page.getByLabel('Matchfil för Synthetic123').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from('{}')});await expect(page.getByRole('status')).toContainText('Scouting uppdaterad');
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
