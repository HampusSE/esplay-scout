import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

const lobby =
  '<div class="root-outlet"><h2>Lag B</h2><div class="h-[52px]"><a href="/u/Frost"><i class="bg-cover"></i></a><div><a href="/u/Frost">Frost</a></div></div><div class="hs-panel" data-fo-ui><h2>Lag A</h2><div class="truncate pl-1 py-1"><a href="/u/Frost">Frost</a></div></div></div>';
async function fixture(page: Page, initial: number | null, delayCT = false) {
  let map = initial;
  let throttled = false;
  let reads = 0;
  await page.route("https://esplay.com/m/synthetic-brief", (r) =>
    r.fulfill({ contentType: "text/html", body: lobby }),
  );
  await page.route("https://esplay.com/api/match/get*", (r) => {
    reads++;
    if (throttled)
      return r.fulfill({ status: 429, headers: { "retry-after": "70" } });
    return r.fulfill({
      json: { map_id: map, users: [{ id: 233, username: "Frost", team: 2 }] },
    });
  });
  await page.goto("https://esplay.com/m/synthetic-brief");
  await page.evaluate((delay) => {
    const w = window as any;
    w.requests = [];
    w.chrome = {
      runtime: {
        onMessage: { addListener: (listener: any) => (w.message = listener) },
        sendMessage: (m: any, cb: any) => {
          if (m.type === "maps")
            return cb({
              ok: true,
              data: { de_mirage: { name: "Mirage", esplay_id: 5 } },
            });
          if (m.type !== "scout") return cb({ ok: true });
          w.requests.push(m);
          const area = m.side === "ct" ? "Window" : "Palace";
          const done = () =>
            cb({
              ok: true,
              data: {
                status: "ready",
                text: area,
                tags: [area],
                matches: 6,
                metrics: [
                  {
                    metric: "position_20s",
                    value: area,
                    numerator: 9,
                    denominator: 20,
                    matches: 6,
                    sufficient: true,
                  },
                  {
                    metric: "opening_duel",
                    numerator: 0,
                    denominator: 20,
                    matches: 6,
                    sufficient: true,
                  },
                ],
              },
            });
          if (delay && m.side === "ct") w.finish = done;
          else done();
        },
      },
    };
  }, delayCT);
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  return {
    select: (i: number) => {
      map = i;
    },
    block: () => {
      throttled = true;
    },
    reads: () => reads,
  };
}
async function refresh(page: Page) {
  return page.evaluate(
    () =>
      new Promise<boolean>((resolve) =>
        (window as any).message(
          { type: "refresh", side: "ct" },
          null,
          (result: any) => resolve(result.ok),
        ),
      ),
  );
}
test("inga rapporter före kartval eller på okända kartor, inget intrång i Overtime", async ({
  page,
}) => {
  const f = await fixture(page, null);
  await expect(page.locator(".esplay-scout-inline")).toHaveText(
    "Inväntar kartval ›",
  );
  await expect(
    page.locator(
      ".hs-panel .esplay-scout-inline,.hs-panel .esplay-scout-team-actions",
    ),
  ).toHaveCount(0);
  f.select(9999);
  await refresh(page);
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Kartan saknar stöd",
  );
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  f.select(5);
  await refresh(page);
  await expect(page.locator(".esplay-scout-inline")).toContainText("Window");
  await page.getByRole("button", { name: "Matchöversikt för lag B" }).click();
  const panel = page.getByRole("dialog", { name: "Matchöversikt" });
  await expect(panel).toContainText("0/20");
  await expect(panel).toContainText("Saknas");
  await panel.getByText("30 s", { exact: true }).click();
  await expect(panel).not.toContainText("Window");
  await page.evaluate(() =>
    history.pushState(null, "", "/m/synthetic-brief/replay"),
  );
  await expect(panel).toHaveCount(0);
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
});
test("försenad CT-data kan inte ersätta vald T-sida", async ({ page }) => {
  await fixture(page, 5, true);
  await page.waitForFunction(() => !!(window as any).finish);
  await page.getByRole("button", { name: "Matchöversikt för lag B" }).click();
  const panel = page.getByRole("dialog", { name: "Matchöversikt" });
  await panel.getByText("T", { exact: true }).click();
  await expect(panel).toContainText("Palace");
  await page.evaluate(() => (window as any).finish());
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "T · Palace",
  );
  await expect(panel).not.toContainText("Window");
  expect(
    await page.evaluate(() => (window as any).requests.map((m: any) => m.side)),
  ).toEqual(["ct", "t"]);
});
test("matchens anropsgräns gäller även vid manuell uppdatering", async ({
  page,
}) => {
  const f = await fixture(page, 5);
  await expect(page.locator(".esplay-scout-inline")).toContainText("Window");
  f.block();
  await refresh(page);
  await expect(page.locator(".esplay-scout-team-actions")).toHaveCount(0);
  expect(await refresh(page)).toBe(false);
  expect(f.reads()).toBe(2);
});

test("popupen läser aktiv sida och inväntar rapporten efter byte", async ({
  page,
}) => {
  await page.goto("/");
  await page.setContent(await readFile("extension/popup.html", "utf8"));
  await page.addStyleTag({ path: "shared/design.css" });
  await page.addStyleTag({ path: "extension/popup.css" });
  await page.evaluate(() => {
    let side = "t",
      loading = false;
    (window as any).chrome = {
      tabs: {
        query: async () => [
          { id: 123, url: "https://esplay.com/m/synthetic-brief" },
        ],
        sendMessage: async (tab: number, msg: any) => {
          if (tab !== 123) throw Error();
          if (msg.type === "refresh") {
            side = msg.side;
            loading = true;
            return { ok: true };
          }
          const state = {
            side,
            match: "synthetic-brief",
            enabled: true,
            map: "Mirage",
            loading,
            players: 10,
            reports: side === "ct" ? 7 : 5,
          };
          loading = false;
          return state;
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/popup.js", "utf8"),
  });
  await expect(page.locator("#side")).toHaveValue("t");
  await expect(page.locator("#status")).toContainText("5 av 10");
  await page.locator("#side").selectOption("ct");
  await expect(page.locator("#status")).toContainText("7 av 10");
  await expect(page.locator("#overview")).toBeEnabled();
});
