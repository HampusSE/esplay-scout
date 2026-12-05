// Real cloud + real extension in an isolated Brave profile; requires local helper to be stopped.
import { chromium, expect } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
try {
  await fetch("http://127.0.0.1:8000/api/maps", {
    signal: AbortSignal.timeout(700),
  });
  throw Error("Stoppa hjälptjänsten för ett verkligt molntest.");
} catch (error) {
  if (error.message?.startsWith("Stoppa")) throw error;
}
const db = new DatabaseSync(resolve("data/scout.db"), { readOnly: true });
const candidate = db
  .prepare(
    `SELECT p.player_id,p.map,i.esplay_id FROM profiles p JOIN identity_links i ON i.player_id=p.player_id WHERE p.side='ct' AND json_extract(p.data,'$.profile.status')='ready' LIMIT 1`,
  )
  .get();
db.close();
if (!candidate)
  throw Error("En verifierad profil med tillräckligt underlag krävs.");
const extension = resolve("extension/dist");
const context = await chromium.launchPersistentContext("", {
  headless: true,
  executablePath:
    process.env.SCOUT_BROWSER_EXECUTABLE ||
    "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
  ],
});
try {
  const worker =
    context.serviceWorkers()[0] ||
    (await context.waitForEvent("serviceworker"));
  const page = await context.newPage();
  await page.goto(new URL("/dashboard.html", worker.url()).href);
  await expect(page.getByRole('status')).toContainText('Anslut Scout');
  await page.getByLabel('Personlig anslutningsfil').setInputFiles(resolve('data/cloud/pilot-desktop-reader.connection.json'));
  await expect(page.locator('#players button').first()).toBeVisible();
  await page.getByLabel('Spelare',{exact:true}).fill(candidate.player_id);
  await page.getByLabel('Karta',{exact:true}).selectOption(candidate.map);
  await page.getByRole('button',{name:'Visa scouting',exact:true}).click();
  await expect(page.locator('#profile .metric').first()).toBeVisible();
  const result = await page.evaluate(
    (message) =>
      new Promise((resolve) => chrome.runtime.sendMessage(message, resolve)),
    {
      type: "scout",
      player_id: "esplay:" + candidate.esplay_id,
      map: candidate.map,
      side: "ct",
    },
  );
  if (!result.ok || result.data.status !== "ready" || result.data.matches < 3)
    throw Error("Molnscouting kunde inte läsas utan hjälptjänst.");
  const maps=JSON.parse(await readFile('cloud/maps.json','utf8'));
  const lobby=await context.newPage(),url='https://esplay.com/m/scout-cloud-verification';
  await lobby.route(url,r=>r.fulfill({contentType:'text/html',body:'<main><h1>Verifieringslobby</h1><div class="truncate pl-1 py-1"><div><div><a class="truncate" href="/u/Verifieradspelare">Verifieradspelare</a></div></div></div></main>'}));
  await lobby.route('https://esplay.com/api/match/get*',r=>r.fulfill({json:{map_id:maps[candidate.map].esplay_id,users:[{id:Number(candidate.esplay_id),username:'Verifieradspelare',team:1}]}}));
  await lobby.route('https://esplay.com/api/user/me*',r=>r.fulfill({status:401,json:{}}));
  await lobby.goto(url);
  await expect(lobby.locator('.esplay-scout-inline')).toContainText(result.data.tags[0]);
  console.log(
    JSON.stringify({
      realExtension: true,
      realCloud: true,
      localServiceReachable: false,
      dashboard: true,
      inlineLobby: true,
      status: result.data.status,
      matches: result.data.matches,
      metrics: result.data.metrics.length,
    }),
  );
} finally {
  await context.close();
}
