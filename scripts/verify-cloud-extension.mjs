// Real cloud + real extension in an isolated Brave profile; requires local helper to be stopped.
import { chromium } from "playwright";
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
const connection = JSON.parse(
  await readFile("data/cloud/pilot-desktop-reader.connection.json", "utf8"),
);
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
  await worker.evaluate(
    async (c) => chrome.storage.local.set({ scoutCloudConnection: c }),
    connection,
  );
  const page = await context.newPage();
  await page.goto(new URL("/onboarding.html", worker.url()).href);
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
  console.log(
    JSON.stringify({
      realExtension: true,
      realCloud: true,
      localServiceReachable: false,
      status: result.data.status,
      matches: result.data.matches,
      metrics: result.data.metrics.length,
    }),
  );
} finally {
  await context.close();
}
