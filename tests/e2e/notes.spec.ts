import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

async function open(page: Page, name = "Nova", id = 15, panel = "popup") {
  await page.route("**/icons/icon48.png", (route) =>
    route.fulfill({ path: "extension/dist/icons/icon48.png" }),
  );
  await page.goto("/");
  await page.setContent(await readFile("extension/" + panel + ".html", "utf8"));
  for (const file of ["design", panel])
    await page.addStyleTag({ path: "extension/dist/" + file + ".css" });
  await page.evaluate(
    ({ name, id }) => {
      const w = window as any;
      w.messages = [];
      w.chrome = {
        tabs: {
          query: async () => [{ id: 123, url: "https://esplay.com/m/syn" }],
          sendMessage: async (_: number, m: any) => {
            w.messages.push(m);
            return {
              match: "syn",
              enabled: true,
              side: "ct",
              map: "Mirage",
              roster: [
                { username: name, team: 2, id },
                { username: "Liv", team: 1, id: 10 },
              ],
              players: 2,
              reports: 0,
              needsConnection: true,
              own: 1,
            };
          },
        },
        runtime: {
          sendMessage: (m: any, cb: any) => {
            w.messages.push(m);
            cb({ ok: true, data: { cloud: false, local: false } });
          },
        },
        storage: { onChanged: { addListener: () => {} } },
      };
    },
    { name, id },
  );
  await page.addScriptTag({
    content: await readFile("extension/dist/" + panel + ".js", "utf8"),
  });
}
const note = "Brukar hålla Window med AWP. Testa en tidig smoke.";
test("anteckningar följer Esplay-ID och lämnar inte tillägget", async ({
  page,
}) => {
  await open(page);
  const root = page.locator("#notes"),
    textarea = root.locator("textarea");
  await root.locator("summary").click();
  await textarea.fill(note);
  await root.locator("select").selectOption("10");
  await expect(textarea).toHaveValue("");
  await root.locator("select").selectOption("15");
  await expect(textarea).toHaveValue(note);
  await textarea.press("Control+Enter");
  await expect(root).toContainText("1 i lobbyn");
  await expect(root).toContainText("Sparad i den här webbläsaren");
  await page
    .locator("body")
    .screenshot({ path: "test-results/note-popup.png" });
  expect(
    await page.locator("body").evaluate((b) => b.scrollHeight),
  ).toBeLessThanOrEqual(600);
  expect(
    JSON.stringify(await page.evaluate(() => (window as any).messages)),
  ).not.toContain(note);
  await open(page, "Nova", 16);
  await expect(root.locator("details")).not.toHaveAttribute("open", "");
  await root.locator("summary").click();
  await expect(textarea).toHaveValue("");
  await open(page, "Luna", 15);
  await expect(root.locator("details")).toHaveAttribute("open", "");
  await expect(textarea).toHaveAccessibleName("Anteckning om Luna");
  await expect(textarea).toHaveValue(note);
  await root.getByText("Radera", { exact: true }).click();
  await root.getByText("Radera nu", { exact: true }).click();
  await expect(textarea).toHaveValue("");
  expect(
    await page.evaluate(() => localStorage.getItem("scout.player.15")),
  ).toBeNull();
});
test("anteckningsboken söker och redigerar utan att skriva över en ändring i en annan flik", async ({
  page,
  context,
}) => {
  await open(page);
  await page.locator("#notes summary").click();
  await page.locator("#notes textarea").fill(note);
  await page.locator("#notes").getByText("Spara", { exact: true }).click();
  const dashboard = await context.newPage();
  await open(dashboard, "Nova", 15, "dashboard");
  const book = dashboard.locator("#notebook");
  await book.locator("summary").click();
  await expect(book.locator("article")).toContainText(note);
  const search = book.getByRole("searchbox");
  await search.fill("ingen");
  await expect(book).toContainText("Inga träffar");
  await search.fill("window");
  await book.getByText("Redigera").click();
  await book.locator("textarea").fill("Spelar B på Mirage.");
  await book.getByRole("button", { name: "Spara", exact: true }).click();
  await page.locator("#notes textarea").fill("Gammal flik");
  await page.locator("#notes").getByText("Spara", { exact: true }).click();
  await expect(page.locator("#notes")).toContainText("En annan flik");
  await search.fill("Nova");
  await expect(book.locator("article")).toContainText("Spelar B på Mirage.");
  expect(
    JSON.stringify(await dashboard.evaluate(() => (window as any).messages)),
  ).not.toContain(note);
  await dashboard.close();
});
