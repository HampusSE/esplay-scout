import { matchFromUrl } from "./match-route";
import { popupNotes } from "./notes";
const byId = (id: string) => document.getElementById(id)!;
const state = byId("state"),
  info = byId("status");
const side = byId("side") as HTMLSelectElement;
const refresh = byId("refresh") as HTMLButtonElement;
const overview = byId("overview") as HTMLButtonElement;
byId("open").onclick = () =>
  void chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
byId("import").onclick = () =>
  void chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });

const recover = byId("recover") as HTMLButtonElement;
const version = chrome.runtime?.getManifest?.().version;
if (version) byId("build").textContent = "Scout " + version;
let activeMatch: { id: number; match: string } | undefined;
function recovery(label: string, action: () => Promise<void>) {
  recover.textContent = label;
  recover.hidden = false;
  recover.onclick = async () => {
    recover.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (
        !activeMatch ||
        activeMatch.id !== tab?.id ||
        matchFromUrl(tab.url) !== activeMatch.match
      ) {
        info.textContent = "Matchfliken har ändrats. Öppna Scout igen.";
        return;
      }
      await action();
    } catch {
      info.textContent =
        "Öppna matchen och ladda om fliken för att försöka igen.";
    } finally {
      recover.disabled = false;
    }
  };
}
const setNotes = popupNotes(byId("notes"));
async function ready() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !matchFromUrl(tab.url)) {
    state.textContent = "Ingen match";
    return;
  }
  const id = tab.id;
  activeMatch = { id, match: matchFromUrl(tab.url)! };
  let poll = 0;
  let previous = "ct";
  let revision = 0;
  const sync = async () => {
    const version = revision;
    const match = await chrome.tabs.sendMessage(id, { type: "matchSummary" });
    if (version !== revision) return;
    if (match?.match !== activeMatch?.match) throw Error();
    recover.hidden = true;
    if (!match.enabled) {
      state.textContent = "Pausad";
      delete state.dataset.active;
      setNotes();
      info.textContent =
        "Scout är avstängt. Dina tidigare inställningar finns kvar.";
      recovery("Aktivera Scout", async () => {
        const { esplayScoutSettings } = await chrome.storage.local.get(
          "esplayScoutSettings",
        );
        await chrome.storage.local.set({
          esplayScoutSettings: { ...esplayScoutSettings, enabled: true },
        });
        window.close();
      });
      byId("lobby").hidden = true;
      return;
    }
    state.textContent = "I lobbyn";
    state.dataset.active = "";
    byId("lobby").hidden = false;
    byId("map").textContent = match.map || "Matchöversikt";
    side.value = previous = match.side === "t" ? "t" : "ct";
    overview.disabled = !match.players;
    setNotes(match.roster, match.own);
    byId("controls").hidden =
      !!match.waiting || (!match.reports && match.needsConnection);
    overview.textContent = match.waiting
      ? "Öppna kartval"
      : !match.reports && match.needsConnection
        ? "Visa matchhistorik"
        : "Visa matchöversikt";
    if (match.limited)
      info.textContent =
        "Esplay svarar inte just nu. Scout försöker igen senare.";
    else if (!match.players) info.textContent = "Väntar på laguppställningen.";
    else if (match.waiting)
      info.textContent =
        "Jämför lagens resultat och se vilka som spelat ihop innan kartan är vald.";
    else if (match.loading)
      info.textContent =
        "Hämtar rapporter för " + side.value.toUpperCase() + "…";
    else if (match.needsConnection && !match.reports)
      info.textContent =
        "Jämför kartor eller välj Hämta demos vid laget för att analysera rundor i webbläsaren.";
    else if (match.offline && !match.reports)
      info.textContent = "Scoutingdatabasen är offline.";
    else
      info.textContent =
        match.reports +
        " av " +
        match.players +
        " spelare har mätbara rundor på " +
        side.value.toUpperCase() +
        ".";
    if (
      !match.limited &&
      (!match.players || match.loading || match.map === "Inväntar kartval")
    )
      poll = window.setTimeout(() => void sync().catch(disconnected), 800);
  };
  await sync();
  const update = async () => {
    ++revision;
    clearTimeout(poll);
    side.disabled = refresh.disabled = true;
    try {
      const answer = await chrome.tabs.sendMessage(id, {
        type: "refresh",
        side: side.value,
      });
      info.textContent = answer?.ok
        ? "Hämtar rapporter för " + side.value.toUpperCase() + " i lobbyn…"
        : "Kan inte uppdatera just nu. Försök igen senare.";
      if (!answer?.ok) side.value = previous;
      else await sync();
    } catch {
      disconnected();
    } finally {
      side.disabled = refresh.disabled = false;
    }
  };
  side.onchange = refresh.onclick = update;
  overview.onclick = async () => {
    try {
      if ((await chrome.tabs.sendMessage(id, { type: "openBrief" }))?.ok)
        window.close();
      else info.textContent = "Väntar på matchens spelare.";
    } catch {
      disconnected();
    }
  };
}
function disconnected() {
  state.textContent = "Ej ansluten";
  delete state.dataset.active;
  byId("lobby").hidden = true;
  setNotes();
  info.textContent =
    "Scout är inte aktivt i den här fliken. Ladda om matchen efter installation eller uppdatering.";
  if (activeMatch)
    recovery("Ladda om matchfliken", async () => {
      await chrome.tabs.reload(activeMatch!.id);
      window.close();
    });
}
void ready().catch(disconnected);
