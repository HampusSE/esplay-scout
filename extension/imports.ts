import {
  library,
  saveRecording,
  forgetRecording,
  type Recording,
} from "./browser-book";
import { element } from "./dom";
import maps from "../cloud/maps.json";

const labels = new Map(Object.entries(maps).map(([k, v]) => [k, v.name]));
const host = "https://s3.eu-central-1.wasabisys.com/*";
type Pick = { id: string; players: { steam: string; name: string }[] };
type Plan = { map: string; name: string; items: Pick[]; unavailable: number };
type Input = { file: File } | { url: string; map: string; item: Pick };
const get = (id: string) => document.getElementById(id)!;

function matchTime(id: string) {
  const alphabet = "bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW";
  let value = 0n;
  for (const c of id) {
    const index = alphabet.indexOf(c);
    if (index < 0) return;
    value = value * 32n + BigInt(index);
  }
  const time = Number((value >> 13n) + 1700000000000000n) / 1000;
  if (time <= Date.now() + 60_000) return new Date(time).toISOString();
}
function processDemo(
  input: Input,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  return new Promise<Recording>((resolve, reject) => {
    const worker = new Worker(chrome.runtime.getURL("demo-worker.js"), {
      type: "module",
    });
    const abort = () => stop("Avbruten.");
    const timer = setTimeout(() => stop("Analysen tog för lång tid."), 180000);
    function stop(error?: string) {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener("abort", abort);
      if (error) reject(Error(error));
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (typeof data.progress === "number") {
        progress(data.progress);
        return;
      }
      if (data.error) return stop(data.error);
      const game: Recording = data.recording;
      if ("item" in input) {
        if (
          game.map !== input.map ||
          !input.item.players.some((p) => game.players[p.steam])
        )
          return stop(
            "Fel karta eller spelare i filen. Matchen sparades inte.",
          );
        game.match = input.item.id;
        game.played = matchTime(input.item.id);
      }
      stop();
      resolve(game);
    };
    worker.onerror = () => stop("Kunde inte starta läsaren. Ladda om Scout.");
    if (signal.aborted) return abort();
    worker.postMessage(input);
  });
}
export function imports() {
  const files = get("browser-files") as HTMLInputElement;
  const cancel = get("cancel") as HTMLButtonElement;
  const progress = get("reading") as HTMLProgressElement;
  const status = get("import-status");
  const list = get("recordings");
  const action = get("fetch-team") as HTMLButtonElement;
  const queue = get("team-list");
  let busy = false;
  let syncPlan: ((games: Recording[]) => void) | undefined;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.scoutRecordings) void render();
  });
  async function render() {
    const games = await library();
    syncPlan?.(games);
    list.replaceChildren();
    get("saved-count").textContent = games.length
      ? games.length + " av 60 sparade matcher"
      : "Inga sparade matcher ännu";
    for (const g of games) {
      const row = element("div");
      const date = new Date(g.played || g.at).toLocaleDateString("sv-SE");
      const name = labels.get(g.map) ?? g.map;
      row.append(
        element("strong", name),
        element(
          "span",
          g.rounds + " rundor · " + (g.played ? "" : "importerad ") + date,
        ),
      );
      const remove = element("button", "Ta bort");
      remove.type = "button";
      remove.title = "Ta bort " + name + " " + date;
      remove.onclick = async () => {
        if (!remove.dataset.confirm) {
          remove.dataset.confirm = "1";
          remove.textContent = "Bekräfta";
          setTimeout(() => {
            delete remove.dataset.confirm;
            remove.textContent = "Ta bort";
          }, 4000);
          return;
        }
        await forgetRecording(g.hash);
      };
      row.append(remove);
      list.append(row);
    }
  }
  async function run(tasks: (() => Promise<Input>)[]) {
    if (busy || !tasks.length) return;
    busy = files.disabled = action.disabled = true;
    progress.hidden = cancel.hidden = false;
    const controller = new AbortController();
    cancel.onclick = () => controller.abort();
    let added = 0,
      reused = 0,
      failed = 0,
      reason = "";
    try {
      for (const [i, getInput] of tasks.entries()) {
        if (controller.signal.aborted) break;
        const label = "Match " + (i + 1) + " av " + tasks.length;
        progress.removeAttribute("value");
        status.textContent = label + " · Förbereder…";
        try {
          const source = await getInput();
          const game = await processDemo(source, controller.signal, (n) => {
            progress.value = n;
            status.textContent =
              label + " · Analyserar " + Math.min(100, n) + " %";
          });
          if (controller.signal.aborted) break;
          if (await saveRecording(game)) added++;
          else reused++;
        } catch (e) {
          if (controller.signal.aborted) break;
          failed++;
          reason = e instanceof Error ? e.message : "Matchen kunde inte läsas.";
          if (!files.files?.length) break;
        }
      }
      status.textContent = [
        controller.signal.aborted ? "Avbruten" : "Klar",
        added === 1 ? "1 ny match" : added + " nya matcher",
        reused === 1
          ? "1 redan sparad"
          : reused
            ? reused + " redan sparade"
            : "",
        failed ? failed + " misslyckades. " + reason : "",
      ]
        .filter(Boolean)
        .join(" · ");
    } finally {
      busy = files.disabled = action.disabled = false;
      files.value = "";
      progress.hidden = cancel.hidden = true;
      await render();
    }
  }
  files.onchange = () => {
    const selected = Array.from(files.files || []);
    if (selected.length > 10) {
      status.textContent = "Välj högst tio filer åt gången.";
      files.value = "";
      return;
    }
    void run(selected.map((file) => async () => ({ file })));
  };
  void render().catch(() => {
    status.textContent = "Kunde inte läsa sparade matcher.";
  });
  const route = location.hash.match(/^#(\d+)\/([12])\/([\w-]{1,64})$/);
  if (!route) return;
  get("team-plan").hidden = false;
  const [, tab, group, match] = route;
  const team = Number(group);
  async function fromLobby(type: string, id?: string) {
    const r = await chrome.tabs
      .sendMessage(Number(tab), { type, team, match, id })
      .catch(() => undefined);
    if (!r || r.error)
      throw Error(
        r?.error ||
          "Matchfliken har stängts. Öppna lagets demolista från lobbyn igen.",
      );
    return r;
  }
  const hint = get("team-status");
  async function plan() {
    action.hidden = true;
    const info: Plan = await fromLobby("browserPlan");
    let savedCount = 0;
    const options = new Map<Pick, HTMLInputElement>();
    get("team-title").textContent =
      info.name + " · Lag " + (team === 1 ? "A" : "B");
    queue.replaceChildren();
    const update = () => {
      const count = [...options.values()].filter(
        (input) => input.checked,
      ).length;
      action.disabled = !count || busy;
      action.textContent =
        count === 1 ? "Hämta 1 demo" : "Hämta " + count + " demos";
    };
    for (const item of info.items) {
      const label = element("label");
      const box = element("input");
      box.type = "checkbox";
      box.checked = true;
      box.onchange = update;
      options.set(item, box);
      const time = matchTime(item.id);
      const link = element(
        "a",
        (time ? new Date(time).toLocaleDateString("sv-SE") : item.id) + " ↗",
      );
      link.title = "Visa match " + item.id;
      link.href = "https://esplay.com/m/" + encodeURIComponent(item.id);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      label.append(
        box,
        element("span", item.players.map((p) => p.name).join(", ")),
        link,
      );
      queue.append(label);
    }
    syncPlan = (games) => {
      savedCount = games.length;
      for (const [item, box] of options) {
        const saved = games.some((g) => g.match === item.id);
        box.disabled = busy || saved;
        if (saved) box.checked = false;
        box.nextElementSibling!.textContent =
          item.players.map((p) => p.name).join(", ") +
          (saved ? " · Sparad" : "");
      }
      update();
    };
    await render();
    action.hidden = !options.size;
    hint.textContent =
      (info.unavailable
        ? info.unavailable + " spelare saknar en tillgänglig demo. "
        : "") +
      (options.size
        ? "Varje vald match kan använda en nedladdning från ditt Esplay-konto. Låt matchfliken vara öppen."
        : "Inga nya demos hittades på kartan.");
    update();
    action.onclick = async (e) => {
      if (!e.isTrusted || busy) return;
      const selected = [...options]
        .filter(([, box]) => box.checked && !box.disabled)
        .map(([item]) => item);
      if (!selected.length) return;
      if (savedCount + selected.length > 60) {
        hint.textContent =
          "Det finns inte tillräckligt med plats. Ta bort sparade matcher eller välj färre.";
        return;
      }
      const granted = await chrome.permissions
        .request({ origins: [host] })
        .catch(() => false);
      if (!granted) {
        hint.textContent =
          "Åtkomst till Esplays filserver behövs för hämtning. Du kan välja en fil nedan.";
        return;
      }
      await navigator.locks.request(
        "scoutTeamDownload",
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            hint.textContent =
              "En annan flik hämtar demos. Vänta tills den är klar.";
            return;
          }
          const games = await library();
          const remaining = selected.filter(
            (item) => !games.some((g) => g.match === item.id),
          );
          if (games.length + remaining.length > 60 || busy) return;
          for (const box of options.values()) box.disabled = true;
          await run(
            remaining.map((item) => async () => {
              const { url } = await fromLobby("browserLink", item.id);
              return { url, item, map: info.map };
            }),
          );
          await render();
          hint.textContent = [...options.values()].every((box) => box.disabled)
            ? "Alla tillgängliga matcher är sparade."
            : "Varje vald match kan använda en nedladdning från ditt Esplay-konto.";
        },
      );
    };
  }
  void plan().catch((e) => {
    hint.textContent = e.message;
  });
}
