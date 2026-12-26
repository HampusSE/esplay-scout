import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import { matchId, matchFromUrl } from "../../extension/match-route";

test("Samma match före och efter att Esplay har lagt till lagnamnen", async ({
  page,
}) => {
  const id = "JpNcFVqnFfkm";
  const path = "/m/" + id;
  const title = path + "/team-vinter-vs-team-nova";
  let calls = 0;
  await page.route("https://esplay.com/m/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><div hidden><span>Lag A</span></div><section><div class="label">Lag A</div></section><section><h2>Team <span>B</span></h2></section></main>',
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (r) => {
    calls++;
    expect(new URL(r.request().url()).searchParams.get("id")).toBe(id);
    return r.fulfill({
      json: {
        map_id: 5,
        users: [
          { id: 10, team: 1, username: "Vinter" },
          { id: 11, team: 2, username: "Nova" },
        ],
      },
    });
  });
  await page.goto("https://esplay.com" + path);
  await page.evaluate(() => {
    const w = window as any;
    w.sent = [];
    w.chrome = {
      runtime: {
        onMessage: { addListener: (cb: any) => (w.message = cb) },
        sendMessage: (m: any, cb: any) => {
          w.sent.push(m.type);
          cb({
            ok: true,
            data:
              m.type === "maps"
                ? { de_mirage: { name: "Mirage", esplay_id: 5 } }
                : { status: "empty_library", text: "Saknas" },
          });
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  const actions = page.locator(".esplay-scout-team-actions");
  const overview = page.getByRole("button", {
    name: "Matchöversikt för lag B",
  });
  await expect(actions).toHaveCount(2);
  await expect(actions.first()).toBeVisible();
  await overview.click();
  const dialog = page.getByRole("dialog", { name: "Matchöversikt" });
  await expect(dialog).toBeVisible();
  await page.evaluate(
    (slug) => history.replaceState(null, "", slug),
    title + "?lang=sv#stats",
  );
  await page.waitForTimeout(900);
  await expect(dialog).toBeVisible();
  await expect(actions).toHaveCount(2);
  expect(calls).toBe(1);
  await dialog.getByRole("button", { name: /Hämta demos · Lag B/ }).click();
  expect(
    await page.evaluate(
      () =>
        (window as any).sent.filter((x: string) => x === "teamLibrary").length,
    ),
  ).toBe(1);
  await page.keyboard.press("Escape");
  await page.evaluate(
    () =>
      (document.querySelector("main section")!.innerHTML =
        "<strong>Team A</strong>"),
  );
  await expect(
    page.getByRole("button", { name: "Matchöversikt för lag A" }),
  ).toBeVisible();
  await expect(actions).toHaveCount(2);
  await page.evaluate((p) => history.pushState(null, "", p + "/replay"), path);
  await expect(actions).toHaveCount(0);
  await page.evaluate((p) => history.pushState(null, "", p), title);
  await expect(overview).toBeVisible();
  await expect(actions).toHaveCount(2);
});

test("Matchlänkar håller isär resultat, repriser och andra webbplatser", () => {
  for (const path of [
    "/m/test",
    "/m/test/",
    "/m/test/team-a-vs-team-b",
    "/m/test/lag-%C3%A5/",
  ]) {
    expect(matchId(path)).toBe("test");
    expect(matchFromUrl("https://esplay.com" + path + "?x=1#stats")).toBe(
      "test",
    );
  }
  for (const path of [
    "/m/test/replay",
    "/m/test/replay/",
    "/m/test/something/replay",
    "/m/test/%2F",
    "/m/test/%",
    "/m/",
    "/u/test",
    "/m/Test/watch",
  ]) {
    expect(matchId(path)).toBeNull();
  }
  expect(matchFromUrl("https://esplay.com.invalid/m/test")).toBeNull();
});

test("Popupen kan återansluta i en gammal flik utan att ladda om en annan match", async ({
  page,
}) => {
  await page.goto("/");
  await page.setContent(await readFile("extension/popup.html", "utf8"));
  await page.evaluate(() => {
    const w = window as any;
    w.active = { id: 123, url: "https://esplay.com/m/test/team-a-vs-team-b" };
    w.reloaded = [];
    w.chrome = {
      runtime: { getManifest: () => ({ version: "1.1.0" }) },
      storage: { onChanged: { addListener: () => {} } },
      tabs: {
        query: async () => [w.active],
        sendMessage: async () => {
          throw Error("extension updated");
        },
        reload: async (id: number) => w.reloaded.push(id),
      },
    };
    window.close = () => {};
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/popup.js", "utf8"),
  });
  const retry = page.getByRole("button", { name: "Ladda om matchfliken" });
  await expect(retry).toBeVisible();
  await page.evaluate(() => {
    (window as any).active.id = 456;
  });
  await retry.click();
  expect(await page.evaluate(() => (window as any).reloaded)).toEqual([]);
  await page.evaluate(() => {
    (window as any).active.id = 123;
  });
  await retry.click();
  expect(await page.evaluate(() => (window as any).reloaded)).toEqual([123]);
});
