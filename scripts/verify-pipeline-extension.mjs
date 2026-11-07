import { chromium } from "playwright";
import { resolve } from "node:path";
const url = process.env.SCOUT_ESPLAY_TEST_URL;
if (!url || !/^https:\/\/esplay\.com\/m\//.test(url))
  throw Error("Ange SCOUT_ESPLAY_TEST_URL.");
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
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator(".esplay-scout-inline").first().waitFor();
  const meta = await page.evaluate(async () => {
    const id = location.pathname.split("/")[2];
    return (await fetch("/api/match/get?id=" + encodeURIComponent(id))).json();
  });
  const self = meta.users.find((u) => u.team === 1);
  const expected = meta.users
    .filter((u) => u.team === 2)
    .map((u) => "esplay:" + u.id)
    .sort();
  if (expected.length !== 5) throw Error("Expected a five-player roster");
  const worker = context
    .serviceWorkers()
    .find((w) => w.url().endsWith("/background.js"));
  if (!worker) throw Error("Scout service worker not found");
  const requests = [];
  worker.on("console", () => {});
  page.on("console", () => {});
  context.on("request", (request) => {
    if (request.url().endsWith("/api/pipeline/plan"))
      requests.push(request.postDataJSON());
  });
  // Explicit test identity in an isolated profile, never the user's signed-in account.
  await worker.evaluate(async (id) => {
    await chrome.storage.local.set({
      esplayScoutSettings: { selfId: String(id), automatic: true },
    });
  }, self.id);
  await page.waitForFunction(() => {
    const links = [
      ...document.querySelectorAll(
        'div.truncate.pl-1.py-1 a.truncate[href^="/u/"]',
      ),
    ].filter((a) => a.textContent?.trim());
    return (
      links.length >= 10 &&
      links.every((a) =>
        a
          .closest("div.truncate.pl-1.py-1")
          ?.querySelector(".esplay-scout-inline"),
      )
    );
  });
  const deadline = Date.now() + 15000;
  while (!requests.length && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 100));
  if (
    requests.length &&
    JSON.stringify([...requests[0].opponents].sort()) !==
      JSON.stringify(expected)
  )
    throw Error("Wrong opponents");
  const result = await worker.evaluate(async () => {
    const r = await fetch("http://127.0.0.1:8000/api/pipeline");
    return r.json();
  });
  // Verify extension-origin session negotiation and a protected write directly.
  const write = await worker.evaluate(
    async (data) => {
      const s = await fetch("http://127.0.0.1:8000/api/extension/session");
      if (!s.ok) return { status: s.status };
      const { token } = await s.json();
      const r = await fetch("http://127.0.0.1:8000/api/pipeline/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Scout-Token": token },
        body: JSON.stringify(data),
      });
      return { status: r.status, data: await r.json() };
    },
    { opponents: expected, map: "de_mirage", references: [] },
  );
  if (write.status !== 200)
    throw Error("Protected extension write failed: " + write.status);
  if (!requests.length)
    throw Error("Automatic planning request was not observed");
  console.log(
    JSON.stringify({
      installed: true,
      unfinishedMatch: meta.completed == null,
      opponents: requests[0].opponents.length,
      automaticPlan: true,
      protectedWrite: true,
      history: write.data.history_status,
      remoteDownloads: result.provider.automatic_downloads,
      inlineRows: await page.locator(".esplay-scout-inline").count(),
    }),
  );
} finally {
  await context.close();
}
