import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
test("installationsguiden kan slutföras utan tio demos och kräver aktivt samtycke", async ({
  page,
}) => {
  await page.goto("/");
  let readerAllowed = true;
  await page.route(
    "https://esplay-scout-shared.seeberghampus.workers.dev/v1/maps",
    (r) =>
      r.fulfill({
        status: readerAllowed ? 200 : 401,
        json: readerAllowed
          ? { de_mirage: { name: "Mirage" } }
          : { error: "unauthorized" },
      }),
  );
  await page.setContent(await readFile("extension/onboarding.html", "utf8"));
  await page.addStyleTag({
    content: await readFile("shared/design.css", "utf8"),
  });
  await page.addStyleTag({
    content: await readFile("extension/onboarding.css", "utf8"),
  });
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
  await page.getByText("Valfri profilinställning", { exact: true }).click();
  await page.locator("#self").fill("123");
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect(page.locator("#done")).toContainText("Ange SteamID64");
  expect(
    await page.evaluate(() => (window as any).saved.scoutOnboardingComplete),
  ).toBeUndefined();
  await page
    .locator("#self")
    .fill("https://steamcommunity.com/profiles/76561198000000001/");
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect(page.locator("#done")).toContainText(
    "Inställningarna är sparade",
  );
  expect(consent.accepted).toBe(false);
  expect(
    await page.evaluate(
      () => (window as any).saved.esplayScoutSettings.selfSteamId,
    ),
  ).toBe("76561198000000001");
  expect(
    await page.evaluate(() => (window as any).saved.esplayScoutSettings.selfId),
  ).toBe("");
  expect(
    await page.evaluate(() => (window as any).saved.scoutOnboardingComplete),
  ).toBe(true);
  await page
    .getByText("Avancerat: delning från lokal analystjänst", { exact: true })
    .click();
  await page.locator("#share").check();
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect.poll(() => consent.accepted).toBe(true);
  const connection = {
    service_url: "https://esplay-scout-shared.seeberghampus.workers.dev",
    token: "synthetic-reader-token-for-test",
    scope: "write",
  };
  await page.getByLabel("Personlig anslutningsfil").setInputFiles({
    name: "connection.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(connection)),
  });
  await expect(page.locator("#cloud-state")).toContainText(
    "Filen kunde inte användas",
  );
  expect(
    await page.evaluate(() => (window as any).saved.scoutCloudConnection),
  ).toBeUndefined();
  connection.scope = "read";
  await page.getByLabel("Personlig anslutningsfil").setInputFiles({
    name: "reader.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(connection)),
  });
  await expect(page.locator("#cloud-state")).toContainText(
    "Din personliga pilotanslutning är sparad",
  );
  expect(
    await page.evaluate(() => (window as any).saved.scoutCloudConnection.scope),
  ).toBe("read");
  readerAllowed = false;
  await page.getByLabel("Personlig anslutningsfil").setInputFiles({
    name: "revoked.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        ...connection,
        token: "synthetic-revoked-reader-token",
      }),
    ),
  });
  await expect(page.locator("#cloud-state")).toContainText(
    "Filen kunde inte användas",
  );
  expect(
    await page.evaluate(() => (window as any).saved.scoutCloudConnection.token),
  ).toBe(connection.token);
});

test("aktiveringskod ersätter filimport och central analys kräver eget aktivt samtycke", async ({
  page,
}) => {
  const origin = "https://esplay-scout-shared.seeberghampus.workers.dev";
  await page.goto("/");
  await page.setContent(await readFile("extension/onboarding.html", "utf8"));
  await page.addStyleTag({
    content: await readFile("shared/design.css", "utf8"),
  });
  await page.addStyleTag({
    content: await readFile("extension/onboarding.css", "utf8"),
  });
  await page.route("http://127.0.0.1:8000/api/**", (r) =>
    r.abort("connectionrefused"),
  );
  let nonce = "";
  await page.route(origin + "/v1/access/redeem", async (r) => {
    const data = r.request().postDataJSON();
    expect(data.code).toBe("A1".repeat(16));
    expect(data.nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    if (nonce) expect(data.nonce).toBe(nonce);
    nonce = data.nonce;
    await r.fulfill({
      json: {
        scope: "read",
        token: "synthetic-personal-reader-token-for-test",
      },
    });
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
  await expect(page.locator("#central-consent")).not.toBeChecked();
  await page.getByLabel("Aktiveringskod").fill("A1A1-".repeat(7) + "A1A1");
  await page.getByRole("button", { name: "Aktivera", exact: true }).click();
  await expect(page.locator("#cloud-state")).toContainText(
    "Scout är aktiverat",
  );
  await expect(page.getByLabel("Aktiveringskod")).toHaveValue("");
  expect(
    await page.evaluate(() => (window as any).saved.scoutCloudConnection.scope),
  ).toBe("read");
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  expect(
    await page.evaluate(() => (window as any).saved.scoutCentralConsent),
  ).toBeNull();
  await page.locator("#central-consent").check();
  await page.getByRole("button", { name: "Spara och kom igång" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).saved.scoutCentralConsent))
    .toBe("scout-central-v1");
  await expect(page.locator("#done")).toContainText("Öppna Esplay");
  await page.screenshot({
    path: "test-results/central-onboarding.png",
    fullPage: true,
  });
});
