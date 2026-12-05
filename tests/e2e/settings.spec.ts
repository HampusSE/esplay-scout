import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
async function fixture(page: any, accountId: number | null = 123) {
  let map = 5;
  await page.route("https://esplay.com/m/scout-settings", (r: any) =>
    r.fulfill({
      contentType: "text/html",
      body: '<style>#nav{position:fixed;top:0;left:0;width:180px;height:50px;background:#444}</style><nav id="nav"><button>Esplay navigation</button></nav><main style="margin-top:80px"><div class="truncate pl-1 py-1"><div><div><a class="truncate" href="/u/VerifiedPlayer">VerifiedPlayer</a></div></div></div></main>',
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (r: any) =>
    r.fulfill({
      json: {
        map_id: map,
        users: [{ id: 123, username: "VerifiedPlayer", team: 1 }],
      },
    }),
  );
  await page.route("https://esplay.com/api/user/me*", (r) => {
    expect(r.request().method()).toBe("POST");
    return r.fulfill({status: accountId === null ? 401 : 200, json: {id: accountId}});
  });
  await page.goto("https://esplay.com/m/scout-settings");
  await page.evaluate(() => {
    const w = window as any;
    w.saved = {};
    w.calls = [];
    w.chrome = {
      storage: {
        local: {
          get: async () => w.saved,
          set: async (v: any) => {
            Object.assign(w.saved, v);
          },
        },
        onChanged: { addListener: (fn: any) => (w.storageChanged = fn) },
      },
      runtime: {
        onMessage: { addListener: (fn: any) => (w.message = fn) },
        sendMessage: (m: any, cb: any) => {
          w.calls.push(m);
          if (m.type === "maps")
            cb({
              ok: true,
              data: {
                de_mirage: { name: "Mirage", esplay_id: 5 },
                de_inferno: { name: "Inferno", esplay_id: 6 },
              },
            });
          else if (m.type === "cancelScout") cb({ ok: true });
          else
            cb({
              ok: true,
              data: w.offline
                ? undefined
                : {
                    status: "ready",
                    text:
                      m.map === "de_inferno"
                        ? "Apartments vid 20 s"
                        : "Window vid 20 s",
                    tags: [
                      m.map === "de_inferno"
                        ? "Apartments vid 20 s"
                        : "Window vid 20 s",
                      "Första duellen 20 %",
                    ],
                    matches: 3,
                    metrics: [
                      {
                        metric: "position_20s",
                        value: "Window",
                        denominator: 30,
                        confidence: "måttligt underlag",
                        sufficient: true,
                      },
                    ],
                  },
            });
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Window vid 20 s",
  );
  return {
    setMap: (value: number) => {
      map = value;
    },
  };
}
test("inställningar sparas, filtrerar lag och ger tillgänglig detaljvy", async ({
  page,
}) => {
  await fixture(page);
  await page.locator(".esplay-scout-inline button").click();
  await expect(page.getByRole("dialog")).toContainText("30 rundor");
  await page.getByRole("button", { name: "Stäng spelarvy" }).click();
  await page.getByRole("button", { name: "Esplay Scout", exact: true }).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toHaveCSS("color", "rgb(236, 236, 234)");
  await expect(panel.locator('[name="ownTeam"]')).toHaveCount(0);
  await panel.locator('[name="teammates"]').uncheck();
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
  await panel.locator('[name="teammates"]').check();
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(1);
  await panel.locator('[name="enabled"]').uncheck();
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as any).saved.esplayScoutSettings.enabled,
    ),
  ).toBe(false);
  await panel.locator('[name="enabled"]').check();
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});
test("kartbyte, sen Enhancer-injektion, isolering och cleanup", async ({
  page,
}) => {
  const f = await fixture(page);
  f.setMap(6);
  await page.evaluate(() =>
    (window as any).message({ type: "refresh", side: "t" }, null, () => {}),
  );
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "T · Apartments",
  );
  await page.evaluate(() => {
    const e = document.createElement("div");
    e.id = "esplay-enhancer-runtime-root";
    e.textContent = "Extern meny";
    document.body.append(e);
    const stats = document.createElement("div");
    stats.dataset.componentId = "match-player-stats_fixture";
    stats.textContent = "Extern statistik";
    document.querySelector("main")!.append(stats);
  });
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(1);
  await expect(page.locator("[data-component-id]")).toHaveText(
    "Extern statistik",
  );
  expect(await page.locator("body > style").count()).toBe(0);
  const collision = await page.evaluate(() => {
    const a = document
        .querySelector("#esplay-scout-root")!
        .getBoundingClientRect(),
      b = document.querySelector("#nav")!.getBoundingClientRect();
    return (
      a.left < b.right &&
      a.right > b.left &&
      a.top < b.bottom &&
      a.bottom > b.top
    );
  });
  expect(collision).toBe(false);
  await page.evaluate(() => history.pushState({}, "", "/u/left-match"));
  await expect(page.locator("#esplay-scout-root")).toHaveCount(1);
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
  await expect(page.locator("[data-component-id]")).toHaveText(
    "Extern statistik",
  );
  await page.evaluate(() => history.pushState({}, "", "/m/scout-settings"));
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(1);
  await expect(page.locator("#esplay-scout-root")).toHaveCount(1);
});
test("offline databas återhämtas efter cachetömning utan extra komponenter", async ({
  page,
}) => {
  await fixture(page);
  await page.evaluate(() => ((window as any).offline = true));
  await page.getByRole("button", { name: "Esplay Scout", exact: true }).click();
  await page.getByRole("button", { name: "Rensa cache" }).click();
  await expect(page.locator(".esplay-scout-inline")).toContainText("offline");
  await expect(page.getByRole("dialog")).toContainText(
    "Scoutingdatabasen är offline",
  );
  await page.evaluate(() => ((window as any).offline = false));
  await page.getByRole("button", { name: "Rensa cache" }).click();
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Window vid 20 s",
  );
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(1);
});

test("startsidan dockar Scout under Enhancer och använder topposition utan Enhancer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route("https://esplay.com/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<style>body{background:#101112;color:white;font:14px system-ui}nav{position:fixed;top:0;left:0;right:0;height:55px;background:#18191b}#rank{position:fixed;top:72px;right:280px;width:284px;height:68px;border:1px solid #444;border-radius:12px;padding:8px;box-sizing:border-box}#enhancer{position:fixed;top:68px;left:64px;width:50px;height:300px;background:#7160ed}</style><nav>Esplay</nav><button id="enhancer" class="ee-rail-in">Enhancer</button><section id="rank"><span>Nuvarande rank</span><div>Elite 2</div></section><h1 style="margin-top:180px;text-align:center">Välkommen till Esplay</h1>',
    }),
  );
  await page.goto("https://esplay.com/");
  await page.evaluate(() => {
    const w = window as any;
    w.calls = [];
    w.saved = {};
    w.chrome = {
      runtime: {
        onMessage: { addListener: () => {} },
        sendMessage: (m: any, cb: any) => {
          w.calls.push(m);
          cb({ ok: false });
        },
      },
      storage: {
        local: {
          get: async () => w.saved,
          set: async (v: any) => Object.assign(w.saved, v),
        },
        onChanged: { addListener: () => {} },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  const launcher = page.getByRole("button", {
    name: "Esplay Scout",
    exact: true,
  });
  await expect(launcher).toHaveText("");
  const a = await launcher.boundingBox(),
    b = await page.locator("#enhancer").boundingBox();
  expect(a!.x).toBe(b!.x);
  expect(a!.width).toBe(b!.width);
  expect(a!.y).toBe(b!.y + b!.height + 8);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("#enhancer")!.style.height = "50px";
  });
  await expect
    .poll(async () => (await launcher.boundingBox())!.y)
    .toBe(b!.y + 50 + 8);
  await launcher.click();
  const panel = page.getByRole("dialog");
  await panel.locator('[name="size"]').selectOption("13");
  expect(
    await page.evaluate(() => (window as any).saved.esplayScoutSettings.size),
  ).toBe("13");
  await page.getByRole("button", { name: "Stäng inställningar" }).click();
  await page.evaluate(() => document.querySelector("#enhancer")!.remove());
  await expect(launcher).toBeVisible();
  await expect.poll(async () => (await launcher.boundingBox())!.y).toBe(68);
  await page.setViewportSize({ width: 390, height: 844 });
  await launcher.click();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => (window as any).calls)).toEqual([]);
  await expect(page.locator("#esplay-scout-root")).toHaveCount(1);
});

test("okänt eget lag döljer inte tillgänglig scouting när ett lagfilter är valt", async ({
  page,
}) => {
  await fixture(page, null);
  await page.getByRole("button", { name: "Esplay Scout", exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.locator('[name="teammates"]').uncheck();
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Window vid 20 s",
  );
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Lag ej identifierat",
  );
  await panel.locator('[name="opponents"]').uncheck();
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
});
