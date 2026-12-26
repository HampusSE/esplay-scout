import { imports } from "./imports";
import { library, localPlayers, browserReport } from "./browser-book";
import { notebook } from "./notes";
import { evidence, type Scout } from "./evidence";
import { importConnection } from "./connection";
import { element } from "./dom";
const byId = (id: string) => document.getElementById(id)!;
notebook(byId("notebook"));
imports();
let external = false,
  connected = false;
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
  const n = ++serial;
  const id = player.value.trim();
  const root = byId("profile");
  root.replaceChildren();
  if (!/^(\d{17}|esplay:\d{1,12})$/.test(id)) {
    status("Ange SteamID64 eller esplay: följt av kontots ID.");
    return;
  }

  try {
    status("Hämtar scouting…");
    const p =
      browserReport(
        await library().catch(() => []),
        id,
        map.value,
        side.value === "t" ? "t" : "ct",
      ) ??
      (await send<Scout>({
        type: "scout",
        player_id: id,
        map: map.value,
        side: side.value,
      }));
    if (n !== serial) return;

    root.replaceChildren(
      element(
        "h2",
        (Array.from(byId("players").querySelectorAll("button")).find(
          (b) => b.dataset.id === id,
        )?.firstChild?.textContent || id) +
          " · " +
          map.selectedOptions[0].textContent +
          " · " +
          side.value.toUpperCase(),
      ),
      evidence(p),
    );
    status("Scouting uppdaterad.");
  } catch (e) {
    if (n === serial) status((e as Error).message);
  }
}
async function players(append = false) {
  const games = await library().catch(() => []);
  const saved = localPlayers(games);
  const r = external
    ? await send<any>({
        type: "playerList",
        cursor: append ? cursor : undefined,
      })
    : { players: [], next_cursor: null };
  r.players = r.players.filter(
    (p: { id: string }) => !saved.some((v) => v.id === p.id),
  );
  if (!append) r.players.unshift(...saved);
  const root = byId("players");
  if (!append) root.replaceChildren();
  for (const p of r.players) {
    const b = element("button", p.name || p.id);
    b.dataset.id = p.id;
    b.append(
      element(
        "small",
        String(p.matches || 0) +
          (p.matches === 1 ? " match" : " matcher") +
          " · " +
          (p.maps || [])
            .map(
              (id: string) =>
                Array.from(map.options).find((o) => o.value === id)
                  ?.textContent || id,
            )
            .join(", "),
      ),
    );
    b.onclick = () => {
      player.value = p.id;
      byId("players")
        .querySelectorAll("button")
        .forEach((other) => (other.hidden = false));
      if (
        p.maps?.length &&
        Array.from(map.options).some((o) => o.value === p.maps[0])
      )
        map.value = p.maps[0];
      const currentSide = side.value === "t" ? "t" : "ct";
      const otherSide = currentSide === "t" ? "ct" : "t";
      if (
        !browserReport(games, p.id, map.value, currentSide) &&
        browserReport(games, p.id, map.value, otherSide)
      )
        side.value = otherSide;
      void profile();
    };
    root.append(b);
  }
  byId("roster").hidden = byId("profile").hidden =
    !append && !r.players.length && !external;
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
    external = state.cloud || state.local;
    connected = state.cloud;
    if (connected) void analysisQueue();
    byId("connect").hidden = state.cloud;
    byId("analysis").hidden = !connected;
    status(
      state.cloud
        ? "Molndatabasen är ansluten."
        : state.local
          ? "Ansluten till den lokala databasen."
          : (await library().catch(() => [])).length
            ? "Välj en spelare för att granska de sparade rundorna."
            : "I en Esplay-lobby kan du också välja Hämta demos vid ett lag.",
    );
    const maps = await send<Record<string, { name: string }>>({ type: "maps" });
    const selected = map.value;
    map.replaceChildren();
    for (const [key, m] of Object.entries(maps).filter(([, v]) => v?.name)) {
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
player.addEventListener("input", () => {
  ++serial;
  byId("profile").replaceChildren(
    element("p", "Välj en spelare för att visa scouting."),
  );
  const query = player.value.trim().toLowerCase();
  byId("players")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.hidden = !(b.textContent + " " + b.dataset.id)
          .toLowerCase()
          .includes(query)),
    );
});
player.addEventListener("keydown", (event) => {
  if (event.key === "Enter") void profile();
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
      "Lokal demoimport kräver att analystjänsten körs på datorn. Du kan välja demofiler direkt överst på sidan.",
    );
};
void load();

async function analysisQueue() {
  if (!connected || document.hidden) return;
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
  if (
    area === "local" &&
    (changes.scoutCloudConnection || changes.scoutRecordings)
  ) {
    serial++;
    player.value = "";
    byId("players").replaceChildren();
    byId("profile").replaceChildren(
      element("h2", "Spelarens scouting"),
      element("p", "Välj en spelare och karta."),
    );
    void load();
  }
});
