import { importConnection } from "./connection";
import { element } from "./dom";
const byId = (id: string) => document.getElementById(id)!;
const player = byId("player") as HTMLInputElement,
  map = byId("map") as HTMLSelectElement,
  side = byId("side") as HTMLSelectElement;
let cursor: string | null = null,
  serial = 0;
function send<T>(message: unknown): Promise<T> {
  return new Promise((resolve, reject) =>
    chrome.runtime.sendMessage(message, (r) =>
      chrome.runtime.lastError || !r?.ok
        ? reject(Error(r?.error || "Scoutingdatabasen kunde inte nås."))
        : resolve(r.data),
    ),
  );
}
function status(text: string) {
  byId("status").textContent = text;
}
async function profile() {
  const id = player.value.trim();
  if (!/^(\d{17}|esplay:\d{1,12})$/.test(id)) {
    status("Ange SteamID64 eller esplay: följt av kontots ID.");
    return;
  }
  const n = ++serial;
  try {
    status("Hämtar scouting…");
    const p = await send<any>({
      type: "scout",
      player_id: id,
      map: map.value,
      side: side.value,
    });
    if (n !== serial) return;
    const root = byId("profile");
    root.replaceChildren(
      element(
        "h2",
        id +
          " · " +
          map.selectedOptions[0].textContent +
          " · " +
          side.value.toUpperCase(),
      ),
      element("p", p.text),
    );
    if (p.notice) root.append(element("p", p.notice));
    if (p.latest_match?.played_at)
      root.append(
        element(
          "p",
          "Matchdatum: " +
            new Date(p.latest_match.played_at).toLocaleString("sv-SE"),
        ),
      );
    for (const note of p.latest_match?.limitations || [])
      root.append(element("p", note));
    const metrics = element("div");
    metrics.className = "metrics";
    for (const m of p.metrics || []) {
      const row = element("div");
      row.className = "metric";
      row.append(
        element("strong", m.value || "Underlag saknas"),
        element(
          "p",
          `${m.numerator ?? "?"}/${m.denominator} rundor · ${m.matches || p.matches || 0} matcher · ${p.status === "single_match" ? "Observerat i en match" : m.sufficient ? "Tillräckligt underlag" : "Begränsat underlag"}`,
        ),
      );
      metrics.append(row);
    }
    root.append(metrics);
    status("Scouting uppdaterad.");
  } catch (e) {
    if (n === serial) status((e as Error).message);
  }
}
async function players(append = false) {
  const r = await send<any>({
    type: "playerList",
    cursor: append ? cursor : undefined,
  });
  const root = byId("players");
  if (!append) root.replaceChildren();
  for (const p of r.players) {
    const b = element("button", p.name || p.id);
    b.append(
      element(
        "small",
        `${p.matches || 0} matcher · ${(p.maps || []).join(", ")}`,
      ),
    );
    b.onclick = () => {
      player.value = p.id;
      if (
        p.maps?.length &&
        Array.from(map.options).some((o) => o.value === p.maps[0])
      )
        map.value = p.maps[0];
      void profile();
    };
    root.append(b);
  }
  if (!append && !r.players.length)
    root.append(
      element(
        "p",
        "Ingen analyserad matchdata finns ännu i den anslutna databasen.",
      ),
    );
  cursor = r.next_cursor;
  byId("next").hidden = !cursor;
}
async function load() {
  try {
    const state = await send<{ cloud: boolean; local: boolean }>({
      type: "connectionStatus",
    });
    byId("connect").hidden = state.cloud;
    if (!state.cloud && !state.local) {
      status(
        "Anslut Scout för att läsa scouting. Ingen lokal tjänst eller personlig molnanslutning hittades.",
      );
      return;
    }
    status(
      state.cloud
        ? "Molndatabasen är ansluten. Lokal analys är valfri."
        : "Ansluten till den lokala databasen.",
    );
    const maps = await send<Record<string, { name: string }>>({ type: "maps" });
    const selected = map.value;
    map.replaceChildren();
    for (const [key, m] of Object.entries(maps)) {
      const option = element("option", m.name);
      option.value = key;
      map.append(option);
    }
    map.value = selected in maps ? selected : "de_mirage";
    await players();
  } catch (e) {
    status((e as Error).message);
    byId("connect").hidden = false;
  }
}
byId("connection-file").addEventListener("change", async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    status("Kontrollerar din åtkomst…");
    await importConnection(file);
    await load();
  } catch (e) {
    status((e as Error).message);
  }
});
byId("search").onclick = () => void profile();
map.onchange = side.onchange = () => {
  if (player.value) void profile();
};
byId("next").onclick = () => void players(true).catch((e) => status(e.message));
byId("setup").onclick = () => void send({ type: "onboarding" });
byId("local").onclick = async () => {
  const s = await send<{ local: boolean }>({ type: "connectionStatus" });
  if (s.local)
    void chrome.tabs.create({ url: "http://127.0.0.1:8000/#import" });
  else
    status(
      "Lokal demoimport kräver att analystjänsten körs på datorn. Molnscouting fungerar utan den.",
    );
};
void load();

async function analysisQueue() {
  if (document.hidden) return;
  try {
    const state = await send<{
      available: boolean;
      jobs: { match_id: string; map: string; status: string }[];
    }>({
      type: "pipelineStatus",
      analysisMode: "central",
    });
    byId("analysis-status").textContent = state.available
      ? "Central analys är ansluten. Beställ nya analyser från lagknapparna i Esplay."
      : "Analystjänsten är tillfälligt offline. Sparad scouting är fortfarande tillgänglig.";
    const labels: Record<string, string> = {
      awaiting_link: "Förbereder hämtning",
      queued: "Väntar på analys",
      running: "Analyseras",
      complete: "Klar",
      failed: "Kunde inte slutföras – försök igen från lobbyn",
    };
    byId("analysis-jobs").replaceChildren(
      ...state.jobs
        .slice(0, 20)
        .map((job) =>
          element(
            "li",
            `${job.map.replace(/^de_/, "")} · ${job.match_id} · ${labels[job.status] || "Väntar"}`,
          ),
        ),
    );
  } catch {
    byId("analysis-status").textContent =
      "Central analys är inte ansluten ännu. Du kan fortfarande läsa tillgänglig scouting med din personliga åtkomst.";
    byId("analysis-jobs").replaceChildren();
  }
}
let queueTimer: ReturnType<typeof setTimeout> | undefined;
async function refreshQueue() {
  await analysisQueue();
  queueTimer = setTimeout(() => void refreshQueue(), 10000);
}
void refreshQueue();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void analysisQueue();
});
window.addEventListener("pagehide", () => clearTimeout(queueTimer));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.scoutCloudConnection) {
    serial++;
    byId("players").replaceChildren();
    byId("profile").replaceChildren(
      element("h2", "Spelarens scouting"),
      element("p", "Välj en spelare och karta."),
    );
    void load();
  }
});
