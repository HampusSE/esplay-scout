import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("installationsguiden kan slutföras utan tio demos och kräver aktivt samtycke", async ({
  page,
}) => {
  await page.goto("/");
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
});
