import { importConnection, activateCode } from "./connection";
import { CENTRAL_CONSENT } from "./cloud-service";
import { normalize, steamIdentity } from "./settings";
const base = "http://127.0.0.1:8000/api";
let token: string | undefined;
const text = (id: string, value: string) => {
  document.getElementById(id)!.textContent = value;
};
async function local<T>(path: string, body?: unknown): Promise<T> {
  if (body && !token) {
    const r = await fetch(base + "/extension/session");
    if (!r.ok) throw Error("Den lokala tjänsten kunde inte nås.");
    token = (await r.json()).token;
  }
  const form = body instanceof FormData;
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    credentials: "omit",
    headers: body
      ? {
          "X-Scout-Token": token!,
          ...(form ? {} : { "Content-Type": "application/json" }),
        }
      : undefined,
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  });
  if (!r.ok) throw Error("Den lokala tjänsten kunde inte slutföra åtgärden.");
  return r.json();
}
const self = document.getElementById("self") as HTMLInputElement,
  share = document.getElementById("share") as HTMLInputElement,
  files = document.getElementById("files") as HTMLInputElement;
void (async () => {
  const saved = await chrome.storage.local.get([
    "esplayScoutSettings",
    "scoutSharingConsent",
    "scoutCloudConnection",
    "scoutCentralConsent",
  ]);
  self.value = normalize(saved.esplayScoutSettings).selfSteamId;
  share.checked = saved.scoutSharingConsent === true;
  (document.getElementById("central-consent") as HTMLInputElement).checked =
    saved.scoutCentralConsent === CENTRAL_CONSENT;
  text(
    "cloud-state",
    saved.scoutCloudConnection
      ? "En personlig molnanslutning finns sparad. Öppna dashboarden för att kontrollera åtkomsten."
      : "Ingen molnanslutning finns ännu. Importera din personliga läsfil för att se scouting utan lokal analys.",
  );
  try {
    const s = await local<{ configured: boolean; consent: boolean }>(
      "/pipeline/shared",
    );
    share.checked = s.consent;
    text(
      "shared",
      s.configured
        ? "Central tjänst är konfigurerad."
        : "Ingen central tjänst är ansluten ännu. Dina uppgifter stannar lokalt.",
    );
    text("connection", "Lokal analys är ansluten.");
  } catch {
    text(
      "connection",
      "Lokal analys är inte ansluten. Du kan slutföra guiden och importera senare.",
    );
    text(
      "shared",
      "Lokal delning är inte ansluten. Molnläsning konfigureras separat ovan.",
    );
  }
})();
document.getElementById("import")!.addEventListener("click", async () => {
  const button = document.getElementById("import") as HTMLButtonElement;
  button.disabled = true;
  const selected = Array.from(files.files || [])
    .sort((a, b) => b.lastModified - a.lastModified)
    .slice(0, 10);
  const progress = document.getElementById("progress")!;
  progress.replaceChildren();
  try {
    for (const file of selected) {
      const row = document.createElement("li");
      row.textContent = file.name + " · förbereder";
      progress.append(row);
      try {
        const stem = file.name.replace(/\.(dem|json)$/i, "");
        const id = /^[A-Za-z0-9]{12}$/.test(stem)
          ? stem
          : "local-" + crypto.randomUUID();
        await local("/pipeline/plan", {
          opponents: [],
          references: [{ match_id: id }],
        });
        const form = new FormData();
        form.append("file", file);
        await local("/pipeline/jobs/" + id + "/file", form);
        row.textContent = file.name + " · köad för analys";
      } catch {
        row.textContent = file.name + " · kunde inte köas, försök senare";
      }
    }
    text(
      "connection",
      selected.length
        ? "Filerna behandlas i importkön. Du kan fortsätta."
        : "Välj matchfiler eller fortsätt utan import.",
    );
  } finally {
    button.disabled = false;
  }
});
document.getElementById("finish")!.addEventListener("click", async () => {
  const value = steamIdentity(self.value);
  if (self.value.trim() && !value) {
    text(
      "done",
      "Ange SteamID64 eller en Steam-profillänk med /profiles/ och 17 siffror. Du kan också lämna fältet tomt.",
    );
    return;
  }
  const saved = await chrome.storage.local.get("esplayScoutSettings");
  await chrome.storage.local.set({
    esplayScoutSettings: normalize({
      ...saved.esplayScoutSettings,
      selfSteamId: value,
      selfId: "",
    }),
    scoutSharingConsent: share.checked,
    scoutOnboardingComplete: true,
    scoutCentralConsent: (
      document.getElementById("central-consent") as HTMLInputElement
    ).checked
      ? CENTRAL_CONSENT
      : null,
  });
  try {
    await local("/pipeline/consent", { accepted: share.checked });
    text(
      "done",
      "Inställningarna är sparade. Öppna Esplay för att använda Scout.",
    );
  } catch {
    text(
      "done",
      "Inställningarna är sparade. Öppna Esplay för att använda Scout. Lokal filimport är valfri.",
    );
  }
});

document.getElementById("activate")!.addEventListener("click", async () => {
  const button = document.getElementById("activate") as HTMLButtonElement;
  button.disabled = true;
  try {
    await activateCode(
      (document.getElementById("activation-code") as HTMLInputElement).value,
    );
    (document.getElementById("activation-code") as HTMLInputElement).value = "";
    text(
      "cloud-state",
      "Scout är aktiverat. Sparad scouting är tillgänglig i Esplay.",
    );
  } catch (error) {
    text(
      "cloud-state",
      error instanceof Error
        ? error.message
        : "Aktivering misslyckades. Försök igen.",
    );
  } finally {
    button.disabled = false;
  }
});

(document.getElementById("cloud-file") as HTMLInputElement).addEventListener(
  "change",
  async (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      await importConnection(file);
      text(
        "cloud-state",
        "Din personliga pilotanslutning är sparad. Öppna en match på Esplay.",
      );
    } catch {
      text(
        "cloud-state",
        "Filen kunde inte användas. Kontrollera att den kommer från pilotens ansvariga och gäller denna tjänst.",
      );
    }
  },
);
