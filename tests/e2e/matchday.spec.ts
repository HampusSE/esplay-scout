import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

const users = [
  "Rim",
  "Disa",
  "Noll",
  "Olle",
  "Stig",
  "Nova",
  "Lo",
  "Vide",
  "Lykke",
  "Mio",
].map((username, i) => ({ username, id: 10 + i, team: i < 5 ? 1 : 2 }));
function results(id: number) {
  const game = (
    id: string,
    map_id: number,
    team = 1,
    score_1 = 13,
    score_2 = 7,
  ) => ({
    id,
    map_id,
    team,
    score_1,
    score_2,
    kills: 18,
    deaths: 12,
    assists: 3,
  });
  const base = [
    game("same" + (id < 15 ? "A" : "B"), 5),
    game("Solo" + id, 4, (id % 2) + 1),
    game("Cache" + id, 102, id % 3 === 0 ? 1 : 2),
    game(
      "Own" + id,
      6,
      2,
      id === 14 ? 12 : id < 14 || id === 16 ? 8 : 13,
      id === 14 ? 12 : id < 14 || id === 16 ? 13 : 10,
    ),
    { ...game("duel" + id, 5), size: 2 },
  ];
  if (id === 10 || id === 15)
    base.push(game("against", 4, id === 10 ? 2 : 1, 13, 9));
  if (id === 10 || id === 19) base.push(game("ally", 4, 1));
  if (id === 15 || id === 16)
    base.push(
      game("duo", 5, 2),
      game("duo", 5, 2),
      game("vs", 5, id === 15 ? 1 : 2),
    );
  else if (id > 16) base.push({ ...game("soloN" + id, 5, 1), kills: 12 });
  return [
    ...base,
    game("acting", 5),
    game("zero", 5, 1, 0, 0),
    { ...game("missing", 5), score_2: null },
    { ...game("in-progress", 5), completed: null },
  ].slice(0, 10);
}

async function start(page: Page, initial: number | null, mode = "normal") {
  await page.setViewportSize({ width: 1366, height: 940 });
  let selected = initial,
    roster = users,
    calls = 0,
    inflight = 0,
    max = 0;
  const url = "https://esplay.com/m/acting";
  const body =
    "<style>body{background:#121315;color:#eee;font:16px system-ui}main{max-width:880px;margin:12vh auto;display:flex;justify-content:space-between}</style><main><div><h2>Lag A</h2></div><div><h2>Lag B</h2></div></main>";
  await page.route(url, (r) => r.fulfill({ contentType: "text/html", body }));
  await page.route("https://esplay.com/api/match/get*", (r) =>
    r.fulfill({
      json: {
        map_id: selected,
        size: 10,
        map_pool: [1, 5, 4, 6, 102, "5", { map_id: 2 }, 9],
        map_bans: [1, { map_id: 9 }],
        users: roster,
      },
    }),
  );
  await page.route("https://esplay.com/api/user/me*", (r) =>
    r.fulfill({ json: { id: 10 } }),
  );
  await page.route(
    "https://esplay.com/api/profile/matches/list?*",
    async (r) => {
      calls++;
      max = Math.max(max, ++inflight);
      const id = Number(new URL(r.request().url()).searchParams.get("id"));
      expect(r.request().headers().cookie).toBeUndefined();
      await new Promise((resolve) =>
        setTimeout(resolve, mode === "slow" ? 450 : 35),
      );
      --inflight;
      if (mode === "limited")
        return r.fulfill({ status: 429, headers: { "retry-after": "80" } });
      return r.fulfill({ json: results(id) });
    },
  );
  await page.goto(url);
  await page.evaluate(
    ({ mode }) => {
      const w = window as any;
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value: string) => {
            if (mode === "blocked") throw Error();
            w.copied = value;
          },
        },
      });
      w.chrome = {
        runtime: {
          onMessage: { addListener: (cb: any) => (w.send = cb) },
          sendMessage: (msg: any, cb: any) => {
            if (msg.type === "maps")
              return cb({
                ok: true,
                data: Object.fromEntries(
                  ["Ancient", "Anubis", "Dust II", "Inferno", "Mirage", "Nuke"]
                    .map((name, i) => ["key" + i, { name, esplay_id: i + 1 }])
                    .concat([
                      ["de_cache", { name: "Cache", esplay_id: 102 }],
                      ["de_overpass", { name: "Overpass", esplay_id: 9 }],
                    ]),
                ),
              });
            if (msg.type !== "scout")
              return cb({ ok: true, data: { jobs: [] } });
            w.lookups = (w.lookups || 0) + 1;
            if (mode === "unlinked")
              return cb({ ok: false, error: "Anslut Scout i dashboarden" });
            const i = Number(msg.player_id.split(":")[1]) % 5;
            const metrics = [
              {
                metric: "position_20s",
                value: ["Window", "Connector", "B site", "Palace", "A ramp"][i],
                numerator: [22, 16, 30, 30, 30][i],
              },
              { metric: "opening_duel", numerator: [4, 12, 30, 30, 30][i] },
              { metric: "damage_0_20s", numerator: [5, 9, 30, 30, 30][i] },
            ].map((m) => ({
              ...m,
              sufficient: true,
              date_range:
                mode === "no-dates"
                  ? null
                  : mode === "old"
                    ? ["2020-02-01", "2020-02-11"]
                    : [new Date().toISOString(), new Date().toISOString()],
              matches: 5,
              denominator: 30,
            }));
            cb({
              ok: true,
              data: {
                text: "Data",
                metrics,
                matches: 5,
                status: i === 2 ? "single_match" : "ready",
                freshness: i === 3 ? "stale" : i === 4 ? "unknown" : "recent",
              },
            });
          },
        },
      };
    },
    { mode },
  );
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  await page.getByRole("button", { name: "Matchöversikt för lag B" }).click();
  const panel = page.getByRole("dialog", { name: "Matchöversikt" });
  const refresh = async () =>
    page.evaluate(
      () =>
        new Promise((r) =>
          (window as any).send({ type: "refresh", side: "ct" }, null, r),
        ),
    );
  return {
    panel,
    calls: () => calls,
    max: () => max,
    select: async (id: number) => {
      selected = id;
      await refresh();
    },
    replace: async () => {
      roster = users.map((p) =>
        p.id === 16 ? { ...p, id: 923, username: "Asta" } : p,
      );
      await refresh();
    },
  };
}

test("veto räknar unika matcher, kända par och kartor utan dubbelräkning", async ({
  page,
}) => {
  const f = await start(page, null);
  const p = f.panel;
  await expect(p).toContainText("5 av 7 kartor kvar");
  await expect(p.locator(".pool .banned")).toHaveCount(2);
  expect(f.calls()).toBe(0);
  await p.getByText("Hämta matchhistorik").click();
  await expect(p).toContainText("10 av 10");
  await page.screenshot({
    path: "test-results/veto.png",
    animations: "disabled",
  });
  await p.getByRole("button", { name: "Kopiera kartor" }).click();
  const veto = await page.evaluate(() => (window as any).copied);
  expect(veto).toContain("Inferno · 4/7 mot 4/7");
  expect(veto).toContain("Nuke · 4/5 (1 oavgjord) mot 1/5");
  const rematch = p.locator('[data-group="opponents"]');
  await expect(rematch).toContainText("Nova");
  await expect(rematch).not.toContainText("Mio");
  await rematch.locator("summary").click();
  await expect(rematch.locator("a")).toHaveCount(1);
  await expect(rematch.locator("a")).toHaveText("Inferno · 9–13 ↗");
  await rematch.locator("summary").click();
  expect(veto).not.toContain("Mirage");
  expect(veto).not.toContain("Overpass");
  expect(f.calls()).toBe(10);
  expect(f.max()).toBeLessThanOrEqual(2);
  const mirage = p.locator('[data-map="5"]');
  await expect(mirage.locator(".record").first()).toContainText("1/1 vunna");
  await expect(mirage.locator(".record").first().locator("i")).toHaveCount(0);
  await expect(mirage.locator(".record").last()).toContainText("4/5 vunna");
  await expect(p.locator(".pairs")).toContainText("Nova + Lo");
  await expect(p.locator(".pairs")).toContainText("2 matcher ihop");
  await mirage.locator("summary").click();
  await expect(mirage.locator("a")).toHaveCount(6);
  await expect(
    mirage
      .locator(".individual")
      .last()
      .getByText("36 / 24 / 6", { exact: true }),
  ).toHaveCount(2);
  await expect(
    mirage
      .locator(".individual")
      .last()
      .getByText("30 / 24 / 6", { exact: true }),
  ).toHaveCount(3);
  await expect(mirage.locator('a[href="/m/vs"]')).toHaveCount(0);
  await expect(mirage.locator('a[href="/m/duo"]')).toContainText("7–13");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(
    await p.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  ).toBeTruthy();
  await f.select(5);
  await expect(p.locator(".person")).toHaveCount(5);
  await p.getByText("Matchhistorik", { exact: true }).click();
  await expect(p).toContainText("4/5 vunna");
  expect(f.calls()).toBe(10);
});
test("kopierar bara färska observationer på rätt lag och tid", async ({
  page,
}) => {
  const { panel: p } = await start(page, 5);
  await expect(p.locator(".quick-read")).toContainText("Nova");
  await expect(p.locator(".quick-read")).toContainText("Lo");
  await page.screenshot({
    path: "test-results/scout-round.png",
    animations: "disabled",
  });
  await p.getByText("Kopiera", { exact: true }).click();
  expect(await page.evaluate(() => (window as any).copied)).toBe(
    "Mirage · Motståndare · CT\nNova · Window efter 20 s (22/30 rundor)\nLo · Deltog i första duellen (12/30 rundor)",
  );
  await p.getByText("10 s", { exact: true }).click();
  await expect(p.locator(".quick-read")).not.toContainText("Window");
  await p.getByText("Ditt lag", { exact: true }).click();
  await expect(p.locator(".quick-read")).toContainText("Disa");
});
test("kopiering har en manuell reservväg när urklipp är blockerat", async ({
  page,
}) => {
  const { panel: p } = await start(page, 5, "blocked");
  await p.getByText("Kopiera", { exact: true }).click();
  await expect(p.getByLabel("Kopiera manuellt")).toHaveValue(
    /Window efter 20 s/,
  );
});
test("historik fungerar utan Scout-kod eller lokal analys", async ({
  page,
}) => {
  const f = await start(page, 5, "unlinked");
  await expect(
    page.locator(".esplay-scout-team-actions button[hidden]"),
  ).toHaveCount(2);
  await f.panel.getByText("Hämta matchhistorik").click();
  await expect(f.panel.locator(".pairs")).toContainText("Nova + Lo");
  const calls = await page.evaluate(() => (window as any).lookups);
  await page.waitForTimeout(1650);
  expect(await page.evaluate(() => (window as any).lookups)).toBe(calls);
  await f.panel.getByText("Rundstart", { exact: true }).click();
  await expect(
    f.panel.getByText("Öppna demobibliotek", { exact: true }),
  ).toBeVisible();
});
test("historikanrop respekterar Esplays anropsgräns", async ({ page }) => {
  const f = await start(page, null, "limited");
  await f.panel.getByText("Hämta matchhistorik").click();
  await expect(f.panel).toContainText("begränsat");
  await f.panel.getByText("Försök igen", { exact: true }).click();
  expect(f.calls()).toBeLessThanOrEqual(2);
});
test("lagbyte avbryter historikläsning utan att visa fel namn", async ({
  page,
}) => {
  const f = await start(page, null, "slow");
  await f.panel.getByText("Hämta matchhistorik").click();
  await expect.poll(f.calls).toBeGreaterThan(0);
  await f.replace();
  await expect(f.panel.getByText("Hämta matchhistorik")).toBeEnabled();
  await page.waitForTimeout(510);
  expect(f.calls()).toBeLessThanOrEqual(2);
  await expect(f.panel.locator(".pairs")).toHaveCount(0);
});

for (const mode of ["no-dates", "old"]) {
  test(
    "historisk statistik stannar i tabellen när tidsunderlaget är " + mode,
    async ({ page }) => {
      const f = await start(page, 5, mode);
      await expect(f.panel.locator(".person")).toHaveCount(5);
      await expect(f.panel.locator(".quick-read")).toHaveCount(0);
      await expect(f.panel.locator(".person").first()).toContainText("Window");
    },
  );
}
