import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
test("installationsguiden kan slutföras utan tio demos och kräver aktivt samtycke", async ({
  page,
}) => {
  await page.goto("/");
  let readerAllowed = true;
  await page.route('https://esplay-scout-shared.seeberghampus.workers.dev/v1/maps',r=>r.fulfill({status:readerAllowed?200:401,json:readerAllowed?{de_mirage:{name:'Mirage'}}:{error:'unauthorized'}}));
  await page.setContent(await readFile("extension/onboarding.html", "utf8"));
  await page.route("**/api/extension/session", (r) =>
    r.fulfill({ json: { token: "synthetic-test-token" } }),
  );
  await page.route("**/api/pipeline/shared", (r) =>
    r.fulfill({ json: { configured: false, consent: false } }),
  );
  let consent: any;
  await page.route("**/api/pipeline/consent", (r) => {
    consent = r.request().postDataJSON();
    return r.fulfill({ json: { consent: consent.accepted } });
  });
  await page.evaluate(() => {
    const w = window as any;
    w.saved = {};
    w.chrome = {
      storage: {
        local: {
          get: async () => w.saved,
          set: async (v: any) => Object.assign(w.saved, v),
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/onboarding.js", "utf8"),
  });
  await expect(page.locator("#share")).not.toBeChecked();
  await page.locator("#self").fill("123");
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect(page.locator("#done")).toContainText("Ange SteamID64");
  expect(await page.evaluate(() => (window as any).saved.scoutOnboardingComplete)).toBeUndefined();
  await page.locator("#self").fill("https://steamcommunity.com/profiles/76561198000000001/");
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect(page.locator("#done")).toContainText(
    "Inställningarna är sparade",
  );
  expect(consent.accepted).toBe(false);
  expect(await page.evaluate(() => (window as any).saved.esplayScoutSettings.selfSteamId)).toBe("76561198000000001");
  expect(await page.evaluate(() => (window as any).saved.esplayScoutSettings.selfId)).toBe("");
  expect(
    await page.evaluate(() => (window as any).saved.scoutOnboardingComplete),
  ).toBe(true);
  await page.locator("#share").check();
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect.poll(() => consent.accepted).toBe(true);
  const connection={service_url:'https://esplay-scout-shared.seeberghampus.workers.dev',token:'synthetic-reader-token-for-test',scope:'write'};
  await page.getByLabel('Personlig anslutningsfil').setInputFiles({name:'connection.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(connection))});
  await expect(page.locator('#cloud-state')).toContainText('Filen kunde inte användas');
  expect(await page.evaluate(()=>(window as any).saved.scoutCloudConnection)).toBeUndefined();
  connection.scope='read';
  await page.getByLabel('Personlig anslutningsfil').setInputFiles({name:'reader.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(connection))});
  await expect(page.locator('#cloud-state')).toContainText('Din personliga pilotanslutning är sparad');
  expect(await page.evaluate(()=>(window as any).saved.scoutCloudConnection.scope)).toBe('read');
  readerAllowed=false;
  await page.getByLabel('Personlig anslutningsfil').setInputFiles({name:'revoked.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...connection,token:'synthetic-revoked-reader-token'}))});
  await expect(page.locator('#cloud-state')).toContainText('Filen kunde inte användas');
  expect(await page.evaluate(()=>(window as any).saved.scoutCloudConnection.token)).toBe(connection.token);

});
