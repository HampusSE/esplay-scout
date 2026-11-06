import tokens from "../shared/design.css";

import { defaults, normalize, steamIdentity, type Settings } from "./settings";

type User = { id: number; username: string; team?: number };

type Meta = { map_id?: number; users: User[] };

type Metric = {
  metric: string;
  value?: string;
  confidence?: string;
  denominator: number;
  matches?: number;
  sufficient: boolean;
};

type Scout = {
  status: string;
  text: string;
  reason?:string;
  freshness?: string;
  notice?: string;
  matches?: number;
  metrics?: Metric[];
  tags?: string[];
  updated_at?: string;
};

let settings: Settings = { ...defaults },
  metadata: Meta | null = null,
  lastMetadata = 0,
  currentPath = "",
  generation = 0;

let maps: Record<string, { esplay_id: number; name: string }> = {};

const identities: Record<string, string> = {};
let identityLookupKey = "", identityLookupAt = 0;

const cache = new Map<string, { at: number; data: Scout }>();

const inflight = new Map<string, Promise<Scout>>();

let controller: AbortController | undefined,
  observer: MutationObserver | undefined,
  timer: ReturnType<typeof setInterval> | undefined,
  pending: ReturnType<typeof setTimeout> | undefined;

let ui: HTMLElement | undefined,
  root: ShadowRoot | undefined,
  connection = "Inväntar anslutning",
  updated = "Ingen uppdatering ännu";

const css =
  tokens +
  `

:host{all:initial;font-family:Inter,system-ui,sans-serif;color:var(--text);color-scheme:dark}button{font:inherit}button:hover{background:var(--surface-hover)}

.launcher{width:100%;height:100%;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);color:var(--accent);display:flex;align-items:center;justify-content:center;gap:7px;font-size:12px;font-weight:600}.launcher svg{width:20px;height:20px}

.dialog{width:min(390px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-lg);padding:20px;box-shadow:0 16px 60px #0008;animation:appear 150ms var(--ease)}

.dialog::backdrop{background:#0006}.header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}h2{font-size:18px;margin:0}h3{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--accent);margin:22px 0 10px}p{font-size:12px;color:var(--muted)}label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;padding:8px 0}select{max-width:155px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px}input{appearance:none;flex-shrink:0;width:28px;height:16px;border:1px solid var(--subtle);border-radius:10px;background:var(--bg);position:relative;cursor:pointer}input::after{content:'';position:absolute;left:3px;top:3px;width:8px;height:8px;border-radius:50%;background:var(--muted);transition:transform 140ms var(--ease)}input:checked{background:var(--accent);border-color:var(--accent)}input:checked::after{background:var(--accent-text);transform:translateX(12px)}button.close{padding:4px 9px;border-radius:6px;font-size:20px}.actions{display:flex;flex-wrap:wrap;gap:8px}.actions button{font-size:12px}.status{border-top:1px solid var(--line);margin-top:18px;padding-top:10px}dl{font-size:12px}dt{color:var(--muted);margin-top:12px}dd{margin:3px 0;color:var(--text)}@keyframes appear{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}

`;

function visible(e: Element) {
  return e.getClientRects().length > 0;
}

function inspect() {
  return {
    url: location.origin + location.pathname,
    match: location.pathname.match(/^\/m\/([A-Za-z0-9_-]+)/)?.[1] || null,
    ids: Array.from(
      new Set(
        Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))
          .filter(visible)
          .map(
            (a) =>
              a.href.match(
                /^https:\/\/steamcommunity\.com\/profiles\/(\d{17})(?:\/|$)/,
              )?.[1],
          )
          .filter((id): id is string => !!id),
      ),
    ),
    mode: location.pathname.endsWith("/replay") ? "replay" : "page",
  };
}

function send<T>(message: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError || !response?.ok) {
          reject(Error("Databasen kunde inte nås"));
          return;
        }
        resolve(response.data);
      });
    } catch {
      reject(Error("Databasen kunde inte nås"));
    }
  });
}

function enhancer() {
  return !!document.querySelector(
    '#esplay-enhancer-runtime-root,[data-component-id^="match-player-stats_"]',
  );
}

function setStatus(ok: boolean) {
  connection = ok
    ? "Ansluten till scoutingdatabasen"
    : "Scoutingdatabasen är offline";
  const status = root?.querySelector(".status");
  if (status) status.textContent = connection + " · " + updated;
}

async function getScout(id: string, map: string | undefined) {
  const key = [id, map, settings.side].join("|"),
    old = cache.get(key);
  if (
    old &&
    Date.now() - old.at <
      (["missing", "pending", "waiting"].includes(old.data.status)
        ? 1000
        : 30000)
  )
    return old.data;
  if (inflight.has(key)) return inflight.get(key)!;
  const request = send<Scout>({
    type: "scout",
    player_id: id,
    map,
    side: settings.side,
  })
    .then((data) => {
      if (cache.size >= 200) cache.delete(cache.keys().next().value!);
      cache.set(key, { at: Date.now(), data });
      setStatus(true);
      if (data.updated_at) {
        updated =
          "Profil uppdaterad " +
          new Date(data.updated_at).toLocaleString("sv-SE");
        setStatus(true);
      }
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}

function detail(result: Scout, map: string | undefined) {
  if (!root || !settings.details) return;
  root.querySelector("#esplay-scout-detail")?.remove();
  const dialog = element("dialog");
  dialog.id = "esplay-scout-detail";
  dialog.className = "dialog";
  const header = element("div");
  header.className = "header";
  header.append(element("h2", "Spelarens scouting"));
  const close = element("button", "×");
  close.className = "close";
  close.setAttribute("aria-label", "Stäng spelarvy");
  close.onclick = () => dialog.close();
  header.append(close);
  dialog.append(
    header,
    element(
      "p",
      (maps[map || ""]?.name || "Ingen karta vald") +
        " · " +
        settings.side.toUpperCase(),
    ),
    element("p", result.text),
  );

  if(result.reason==='identity_unlinked')dialog.append(element('p','Esplay-ID:t saknar ännu en verifierad koppling till demofilernas Steam-ID. Koppla profilen i dashboarden eller hämta kopplingen från en godkänd delad databas.'));
  const dl = element("dl");
  for (const metric of result.metrics || []) {
    dl.append(
      element(
        "dt",
        metric.metric === "opening_duel"
          ? "Deltagande i första duellen"
          : metric.metric === "areas_10_30s"
            ? "Områden vid 10/20/30 sekunder"
            : metric.metric === "damage_0_20s"
              ? "Skada under första 20 sekunderna"
              : "Position vid " +
                metric.metric.replace("position_", "").replace("s", "") +
                " sekunder",
      ),
      element(
        "dd",
        `${metric.sufficient ? "Tillräckligt underlag" : "Otillräcklig data"} · ${metric.denominator} rundor${metric.value ? " · " + metric.value : ""}`,
      ),
    );
  }
  dialog.append(
    dl,
    element(
      "p",
      `${result.matches ?? 0} analyserade matcher. Endast styrkta observationer visas. Aggression, re-peek och rotationer saknar ännu analysstöd.`,
    ),
  );
  root.append(dialog);
  dialog.showModal();
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
}

function ownTeamFor(meta: Meta) {
  return (
    meta.users.find((u) => settings.selfSteamId
      ? identities[String(u.id)] === settings.selfSteamId
      : String(u.id) === settings.selfId)?.team ??
    (settings.ownTeamMatch === inspect().match && settings.ownTeam !== "unknown"
      ? Number(settings.ownTeam)
      : undefined)
  );
}
let lastPlanKey = "",
  lastPlanAt = 0,
  pipelineText = "";
async function updatePipeline(meta: Meta, map: string | undefined) {
  if (!settings.automatic) return;
  const ownTeam = ownTeamFor(meta);
  if (!ownTeam) {
    pipelineText =
      "Koppla ditt SteamID64 i Scout. Saknas en verifierad Esplay-koppling kan du välja ditt lag för denna match.";
    return;
  }
  const opponents = meta.users
    .filter((u) => u.team !== ownTeam && [1, 2].includes(u.team ?? 0))
    .map((u) => "esplay:" + u.id);
  if (opponents.length !== 5) {
    pipelineText = "Inväntar exakt fem motståndare.";
    return;
  }
  const data = {
    opponents,
    map,
    side: settings.side,
    target: Number(settings.historyTarget),
    refresh_old: settings.refreshOld,
    current_only: settings.historyCurrentOnly,
  };
  const key = JSON.stringify([inspect().match, data, settings.concurrency]);
  if (key === lastPlanKey && Date.now() - lastPlanAt < 30000) return;
  lastPlanKey = key;
  lastPlanAt = Date.now();
  try {
    await send({
      type: "pipelineOptions",
      data: { concurrency: Number(settings.concurrency) },
    });
    const result = await send<{
      jobs: { status: string }[];
      unlinked_players?: string[];
      history_status: string;
      reason: string;
    }>({ type: "pipelinePlan", data });
    const active = result.jobs.filter((j) =>
      ["queued", "running", "retry"].includes(j.status),
    ).length;
    pipelineText = active
      ? `Uppdaterar · ${active} matcher i importkön`
      : (result.unlinked_players?.length
          ? `${result.unlinked_players.length} spelare saknar verifierad Steam-koppling. `
          : "") + result.reason;
    const state = root?.querySelector(".pipeline-status");
    if (state) state.textContent = pipelineText;
  } catch {
    pipelineText =
      "Importkön kunde inte nås. Sparad scouting visas fortfarande.";
    lastPlanKey = "";
  }
}

function place(
  anchor: HTMLAnchorElement,
  result: Scout,
  map: string | undefined,
) {
  const row = anchor.closest<HTMLElement>("div.truncate.pl-1.py-1");
  const container =
    settings.placement === "section"
      ? row
      : anchor.parentElement?.parentElement;
  if (!container || !row) return;

  let host = row.querySelector<HTMLElement>(".esplay-scout-inline");
  if (host && host.parentElement !== container) {
    host.remove();
    host = undefined as any;
  }

  if (!settings.insufficient && result.status !== "ready") {
    host?.remove();
    return;
  }

  if (!host) {
    host = element("span");
    host.className = "esplay-scout-inline";
    host.style.cssText =
      "display:block;min-width:0;max-width:100%;white-space:normal;line-height:1.4;margin-top:3px;grid-column:1 / -1;";
    host.attachShadow({ mode: "open" });
    container.append(host);
  }

  const compact =
    settings.layout === "compact" ||
    (settings.auto &&
      ((settings.compactEnhancer && enhancer()) ||
        container.getBoundingClientRect().width < 300));

  const tags = settings.tags
    ? (result.tags?.length ? result.tags : (result.reason==='identity_unlinked'?'Steam-koppling saknas':result.text).split(" · "))
        .slice(0, Math.min(Number(settings.maxTags), compact ? 2 : 3))
        .join(" · ")
    : "Scouting";

  const label =
    (map ? settings.side.toUpperCase() + " · " : "") +
    tags +
    (result.notice
      ? " · " + result.notice
      : result.freshness === "stale"
        ? " · Äldre underlag"
        : result.freshness === "unknown" && result.status === "ready"
          ? " · Matchdatum saknas"
          : "");

  const signature = JSON.stringify([
    label,
    compact,
    settings.size,
    settings.details,
    settings.rounds,
    settings.confidence,
    result,
  ]);
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;

  const shadow = host.shadowRoot!;
  shadow.replaceChildren();
  const style = element("style");
  style.textContent =
    tokens +
    `:host{all:initial;display:block;min-width:0}button{font:${settings.size}px/1.5 Inter,system-ui,sans-serif;color:var(--muted);padding:0;text-align:left;max-width:100%;display:-webkit-box;-webkit-line-clamp:${compact || settings.rounds || settings.confidence ? 1 : 2};-webkit-box-orient:vertical;overflow:hidden}button:hover{color:var(--accent)}small{font:10px/1.5 Inter,system-ui,sans-serif;color:var(--subtle);display:block}`;
  const button = element("button", label + (settings.details ? " ›" : ""));
  button.type = "button";
  button.disabled = !settings.details;
  button.title = label;
  button.onclick = () => detail(result, map);
  shadow.append(style, button);

  if (!compact && (settings.rounds || settings.confidence)) {
    const m = result.metrics?.find((m) => m.sufficient) || result.metrics?.[0];
    const facts = [];
    if (settings.rounds && m)
      facts.push(`${m.denominator} rundor · ${result.matches ?? 0} matcher`);
    if (settings.confidence) facts.push(m?.confidence || "Begränsat underlag");
    shadow.append(element("small", facts.join(" · ")));
  }
}

function clearRows() {
  document.querySelectorAll(".esplay-scout-inline").forEach((e) => e.remove());
}

function settingControl(
  key: keyof Settings,
  label: string,
  options?: [string, string][],
) {
  const row = element("label", label);
  let input: HTMLInputElement | HTMLSelectElement;
  if (options) {
    input = element("select");
    for (const [value, text] of options) {
      const option = element("option", text);
      option.value = value;
      input.append(option);
    }
    input.value = String(settings[key]);
  } else {
    input = element("input");
    input.type = "checkbox";
    input.checked = !!settings[key];
  }
  input.name = key;
  input.addEventListener("change", () => {
    const value =
      input instanceof HTMLInputElement ? input.checked : input.value;
    settings = normalize({
      ...settings,
      [key]: value,
      ...(key === "ownTeam" ? { ownTeamMatch: inspect().match || "" } : {}),
    });
    try {
      void chrome.storage?.local.set({ esplayScoutSettings: settings });
    } catch {}
    generation++;
    controller?.abort();
    if (key === "concurrency")
      void send({
        type: "pipelineOptions",
        data: { concurrency: Number(settings.concurrency) },
      }).catch(() => {});
    clearRows();
    schedule(true);
  });
  row.append(input);
  return row;
}

function openSettings() {
  if (!root) return;
  let dialog = root.querySelector<HTMLDialogElement>("#esplay-scout-settings");
  if (dialog) {
    if (!dialog.open) dialog.showModal();
    return;
  }
  dialog = element("dialog");
  dialog.id = "esplay-scout-settings";
  dialog.className = "dialog";
  dialog.setAttribute("aria-label", "Esplay Scout inställningar");
  const header = element("div");
  header.className = "header";
  header.append(element("h2", "Esplay Scout"));
  const close = element("button", "×");
  close.className = "close";
  close.setAttribute("aria-label", "Stäng inställningar");
  close.onclick = () => dialog!.close();
  header.append(close);
  dialog.append(
    header,
    element("p", "Scouting från dina importerade matcher."),
  );

  const group = (title: string) => dialog!.append(element("h3", title));
  const toggle = (key: keyof Settings, label: string) =>
    dialog!.append(settingControl(key, label));
  const select = (
    key: keyof Settings,
    label: string,
    options: [string, string][],
  ) => dialog!.append(settingControl(key, label, options));

  group("Scouting");
  for (const [key, label] of [
    ["enabled", "Aktivera scouting"],
    ["opponents", "Visa motståndare"],
    ["teammates", "Visa lagkamrater"],
    ["tags", "Visa beteendetaggar"],
    ["details", "Öppna detaljer vid klick"],
    ["mapOnly", "Endast vald karta"],
    ["insufficient", "Visa vid otillräcklig data"],
  ] as [keyof Settings, string][])
    toggle(key, label);

  const identityLabel = element("label", "Mitt SteamID64 eller Steam-profillänk");
  const identityInput = element("input");
  identityInput.type = "text";
  identityInput.name = "selfSteamId";
  identityInput.placeholder = "SteamID64 eller /profiles/…";
  identityInput.value = settings.selfSteamId;
  identityInput.style.cssText =
    "appearance:auto;width:120px;height:30px;border-radius:6px;";
  identityInput.addEventListener("change", () => {
    const value = steamIdentity(identityInput.value);
    identityInput.setCustomValidity(identityInput.value.trim() && !value
      ? "Ange ett giltigt SteamID64 eller en Steam-länk med /profiles/ och 17 siffror." : "");
    if (!identityInput.reportValidity()) return;
    settings = normalize({ ...settings, selfSteamId: value, selfId: "" });
    identityInput.value = settings.selfSteamId;
    void chrome.storage?.local.set({ esplayScoutSettings: settings });
    schedule(true);
  });
  identityLabel.append(identityInput);
  dialog.append(identityLabel);
  select("ownTeam", "Mitt lag (reservval)", [
    ["unknown", "Inte valt"],
    ["1", "Lag 1"],
    ["2", "Lag 2"],
  ]);
  dialog.append(
    element(
      "p",
      "SteamID64 följer kontot vid namnbyten. Sparade Esplay–Steam-kopplingar identifierar ditt lag automatiskt. Lag 1/2 är ett reservval för den aktuella matchen.",
    ),
  );
  select("side", "Analysera sida", [
    ["ct", "CT"],
    ["t", "T"],
  ]);

  dialog.append(
    element(
      "p",
      "Utan kartval visar bred vy endast antal importerade matcher; kartbeteenden blandas aldrig.",
    ),
  );
  group("Automatisk scouting");
  toggle("automatic", "Planera scouting automatiskt");
  select("historyTarget", "Mål för historiska matcher", [
    ["1", "1"],
    ["3", "3"],
    ["5", "5"],
    ["10", "10"],
  ]);
  toggle("historyCurrentOnly", "Prioritera endast aktuell karta");
  toggle("refreshOld", "Uppdatera gamla profiler");
  select("concurrency", "Samtidiga analyser", [
    ["1", "1"],
    ["2", "2"],
  ]);
  const pipelineStatus = element(
    "p",
    pipelineText ||
      "Historikinsamling kräver Esplays tillstånd. Lokala filer kan analyseras automatiskt.",
  );
  pipelineStatus.className = "pipeline-status";
  dialog.append(pipelineStatus);
  const queueLink = element("a", "Öppna importkö");
  queueLink.href = "http://127.0.0.1:8000/#queue";
  queueLink.target = "_blank";
  queueLink.rel = "noopener";
  queueLink.className = "button button-secondary";
  dialog.append(queueLink);
  group("Visning");
  select("layout", "Layout", [
    ["compact", "Kompakt"],
    ["expanded", "Utökad"],
  ]);
  select("size", "Textstorlek", [
    ["10", "10 px"],
    ["11", "11 px"],
    ["12", "12 px"],
    ["13", "13 px"],
  ]);
  toggle("confidence", "Visa underlagets säkerhet");
  toggle("rounds", "Visa antal rundor");
  select("maxTags", "Antal beteenden", [
    ["1", "1"],
    ["2", "2"],
    ["3", "3"],
  ]);

  group("Kompatibilitet");
  toggle("auto", "Automatisk layout");
  toggle("compactEnhancer", "Kompakt med Enhancer");
  select("placement", "Placering av scouting", [
    ["auto", "Under namnet"],
    ["below", "Under namnet, manuell"],
    ["section", "Egen rad i spelarkort"],
  ]);
  const reset = element("button", "Återställ layout");
  reset.className = "button button-secondary";
  reset.onclick = () => {
    settings = {
      ...settings,
      layout: defaults.layout,
      size: defaults.size,
      auto: true,
      compactEnhancer: true,
      placement: "auto",
    };
    void chrome.storage?.local.set({ esplayScoutSettings: settings });
    dialog!.close();
    dialog!.remove();
    openSettings();
    clearRows();
    schedule();
  };
  dialog.append(reset);

  group("Data");
  const actions = element("div");
  actions.className = "actions";
  const clear = element("button", "Rensa cache");
  clear.className = "button button-secondary";
  clear.onclick = () => {
    cache.clear();
    lastMetadata = 0;
    schedule(true);
  };
  const dashboard = element("a", "Öppna dashboard");
  dashboard.className = "button button-primary";
  dashboard.href = "http://127.0.0.1:8000/#lobby";
  dashboard.target = "_blank";
  dashboard.rel = "noopener";
  const setup = element("button", "Profil och delning");
  setup.className = "button button-secondary";
  setup.onclick = () => void send({ type: "onboarding" }).catch(() => {});
  actions.append(clear, dashboard, setup);
  const status = element("p", connection + " · " + updated);
  status.className = "status";
  dialog.append(actions, status);
  root.append(dialog);
  dialog.showModal();
  dialog.addEventListener("close", () => dialog!.remove(), { once: true });
}

let railObserver: ResizeObserver | undefined, observedRail: Element | undefined;

function positionLauncher() {
  if (!ui || !root) return;
  ui.style.visibility = "hidden";

  const obstacles = Array.from(
    document.querySelectorAll(
      'a,button,input,select,nav,header,img,svg,[role="button"],.esplay-enhancer,#esplay-enhancer-runtime-root',
    ),
  )
    .filter((e) => {
      if (e.closest("#esplay-scout-root")) return false;
      // A decorative hero image is not a control. Its enclosing link, if any,
      // remains an obstacle, while small logos and icons remain protected.
      if (e.matches("img,svg") && !e.closest('a,button,[role="button"]')) {
        const rect = e.getBoundingClientRect();
        if (rect.width > 300 && rect.height > 160) return false;
      }
      return true;
    })
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0 && r.width < innerWidth * 0.95);

  const rail = Array.from(document.querySelectorAll(".ee-rail-in")).find(
    (e) => {
      const r = e.getBoundingClientRect();
      return r.width >= 32 && r.width <= 100 && r.height >= 32 && visible(e);
    },
  );
  if (rail !== observedRail) {
    railObserver?.disconnect();
    observedRail = rail;
    if (rail) {
      railObserver = new ResizeObserver(queuePosition);
      railObserver.observe(rail);
    }
  }
  const railRect = rail?.getBoundingClientRect();
  const size = railRect?.width || 50;
  ui.style.width = size + "px";
  ui.style.height = size + "px";
  // Same left column as Enhancer; without Enhancer use its observed top slot.
  const points: [number, number][] = railRect
    ? [[railRect.left, railRect.bottom + 8]]
    : [
        [64, 68],
        [10, 68],
      ];
  for (let y = 68; y <= innerHeight - size - 8; y += size + 8)
    points.push([railRect?.left ?? 64, y]);
  for (let y = 68; y <= innerHeight - size - 8; y += size + 8)
    points.push([10, y]);

  const chosen = points.find(
    ([x, y]) =>
      x >= 4 &&
      x + size <= innerWidth - 4 &&
      y >= 4 &&
      y + size <= innerHeight - 4 &&
      !obstacles.some(
        (r) =>
          x < r.right + 4 &&
          x + size > r.left - 4 &&
          y < r.bottom + 4 &&
          y + size > r.top - 4,
      ),
  );

  // No safe floating area: use a normal-flow launcher rather than covering a control.

  if (!chosen) {
    ui.style.position = "relative";
    ui.style.left = "0";
    ui.style.top = "0";
  } else {
    ui.style.position = "fixed";
    ui.style.left = chosen[0] + "px";
    ui.style.top = chosen[1] + "px";
  }
  ui.style.visibility = "visible";
  root.querySelector(".launcher")?.setAttribute("title", "Esplay Scout");
}

function mount() {
  if (ui?.isConnected) return;
  ui = element("div");
  ui.id = "esplay-scout-root";
  ui.style.cssText =
    "all:initial;position:fixed;z-index:2147483000;display:block;width:50px;height:50px;font:14px/1.5 Inter,system-ui,sans-serif;color:#ececea;";
  root = ui.attachShadow({ mode: "open" });
  const style = element("style");
  style.textContent = css;
  const button = element("button");
  button.className = "launcher";
  button.type = "button";
  button.setAttribute("aria-label", "Esplay Scout");
  button.setAttribute("aria-haspopup", "dialog");
  button.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>';
  button.onclick = openSettings;
  root.append(style, button);
  document.body.append(ui);
  positionLauncher();
}

let refreshRunning = false,
  refreshKey = "",
  refreshSerial = 0,
  refreshAgain = false,
  forceAgain = false;
async function refresh(force = false) {
  const key = location.pathname + "|" + JSON.stringify(settings);
  if (refreshRunning && refreshKey === key) {
    refreshAgain = true;
    forceAgain = forceAgain || force;
    return;
  }
  refreshRunning = true;
  refreshKey = key;
  const serial = ++refreshSerial;
  try {
    mount();
    positionLauncher();
    const path = location.pathname,
      match = inspect().match;
    sitePath = path;
    if (!match || path.endsWith("/replay")) {
      if (currentPath) stopLobby();
      return;
    }
    if (currentPath !== path) {
      stopLobby();
      currentPath = path;
      startLobby();
    }
    mount();
    positionLauncher();
    if (!settings.enabled) {
      clearRows();
      return;
    }
    const epoch = ++generation;
    controller?.abort();
    controller = new AbortController();
    try {
      if (!Object.keys(maps).length) {
        try {
          maps = await send({ type: "maps" });
        } catch {
          setStatus(false);
          return;
        }
      }
      if (epoch !== generation) return;

      if (
        force ||
        !metadata ||
        Date.now() - lastMetadata > (metadata?.map_id ? 10000 : 1000)
      ) {
        const activeController = controller;
        const timeout = setTimeout(() => activeController.abort(), 8000);
        try {
          const response = await fetch(
            "/api/match/get?id=" + encodeURIComponent(match),
            { credentials: "same-origin", signal: activeController.signal },
          );
          if (!response.ok) throw Error();
          const data = await response.json();
          if (epoch !== generation) return;
          metadata = {
            map_id: data.map_id,
            users: Array.isArray(data.users) ? data.users : [],
          };
          lastMetadata = Date.now();
        } finally {
          clearTimeout(timeout);
        }
      }

      const meta = metadata!;
      const selected = Object.entries(maps).find(
        ([, m]) => m.esplay_id === meta.map_id,
      )?.[0];

      // Identity lookup never delays cached scouting. Legacy IDs migrate when
      // a verified mapping exists; new links are retried without a page reload.
      if (settings.selfSteamId || settings.selfId) {
        const ids = meta.users.filter(u => Number.isSafeInteger(u.id)).slice(0, 20).map(u => String(u.id));
        const key = ids.join(",");
        if (ids.length && (key !== identityLookupKey || Date.now() - identityLookupAt > 3000)) {
          identityLookupKey = key;
          identityLookupAt = Date.now();
          void (async () => {
            try {
              const result = await send<{ identities: Record<string, string> }>({ type: "identities", ids });
              if (location.pathname !== path || identityLookupKey !== key || !result.identities || typeof result.identities !== "object") return;
              const previousTeam = ownTeamFor(meta);
              for (const id of ids) {
                const raw = result.identities[id];
                const steam = typeof raw === "string" ? steamIdentity(raw) : "";
                if (steam) identities[id] = steam;
                else delete identities[id];
              }
              if (!settings.selfSteamId && settings.selfId && identities[settings.selfId]) {
                settings = normalize({ ...settings, selfSteamId: identities[settings.selfId], selfId: "" });
                await chrome.storage?.local.set({ esplayScoutSettings: settings });
              }
              if (previousTeam !== ownTeamFor(meta)) schedule();
            } catch { /* Cached scouting stays available while lookup is offline. */ }
          })();
        }
      }

      void updatePipeline(meta, selected);
      const anchors = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('a.truncate[href^="/u/"]'),
      ).filter(
        (a) =>
          visible(a) &&
          a.textContent?.trim() &&
          a.closest("div.truncate.pl-1.py-1"),
      );

      await Promise.all(
        anchors.slice(0, 20).map(async (anchor) => {
          let slug;
          try {
            slug = decodeURIComponent(new URL(anchor.href).pathname.slice(3));
          } catch {
            return;
          }
          const user = meta.users.find((u) => u.username === slug);
          if (!user || !Number.isSafeInteger(user.id)) return;

          const ownTeam = ownTeamFor(meta);
          const own = ownTeam === undefined ? null : ownTeam === user.team;
          if (
            (own === true && !settings.teammates) ||
            (own === false && !settings.opponents) ||
            (own === null && (!settings.teammates || !settings.opponents))
          ) {
            anchor
              .closest("div.truncate.pl-1.py-1")
              ?.querySelector(".esplay-scout-inline")
              ?.remove();
            return;
          }

          try {
            const data = await getScout(
              "esplay:" + user.id,
              selected || undefined,
            );
            const displayData =
              !selected && settings.mapOnly
                ? { ...data, text: "Inväntar kartval" }
                : data;

            if (
              epoch === generation &&
              anchor.isConnected &&
              location.pathname === path
            )
              place(anchor, displayData, selected);
          } catch {
            setStatus(false);
            if (epoch === generation && anchor.isConnected) {
              const previous = cache.get(
                ["esplay:" + user.id, selected, settings.side].join("|"),
              )?.data;
              place(
                anchor,
                previous
                  ? { ...previous, notice: "Uppdatering misslyckades" }
                  : { status: "offline", text: "Scoutingdatabasen är offline" },
                selected,
              );
            }
          }
        }),
      );
    } catch {
      if (epoch === generation) clearRows();
      /* Authorization failures never trigger guessed metadata. */
    }
  } finally {
    if (serial === refreshSerial) {
      refreshRunning = false;
      if (refreshAgain) {
        const nextForce = forceAgain;
        refreshAgain = false;
        forceAgain = false;
        schedule(nextForce);
      }
    }
  }
}

function schedule(force = false) {
  clearTimeout(pending);
  pending = setTimeout(() => void refresh(force), 250);
}

function startLobby() {
  observer = new MutationObserver((records) => {
    if (
      records.every((r) =>
        (r.target as Element).closest?.(
          "#esplay-scout-root,.esplay-scout-inline",
        ),
      )
    )
      return;
    schedule();
  });
  observer.observe(document.body, { subtree: true, childList: true });
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 1500);
}

function stopLobby() {
  generation++;
  controller?.abort();
  if (currentPath) {
    void send({ type: "cancelScout" }).catch(() => {});
    inflight.clear();
  }
  observer?.disconnect();
  observer = undefined;
  clearInterval(timer);
  clearTimeout(pending);
  clearRows();
  root?.querySelector("#esplay-scout-detail")?.remove();
  metadata = null;
  lastMetadata = 0;
  currentPath = "";
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === "inspect") reply(inspect());
  if (message?.type === "refresh") {
    settings.side = message.side === "t" ? "t" : "ct";
    generation++;
    controller?.abort();
    schedule(true);
    reply({ ok: true });
  }
});

// Site-wide settings have their own lifecycle; leaving a lobby stops only scouting.
let siteObserver: MutationObserver | undefined,
  positionFrame: number | undefined;
let sitePath = location.pathname,
  navigation: ReturnType<typeof setInterval> | undefined;
function queuePosition() {
  if (positionFrame !== undefined) return;
  positionFrame = requestAnimationFrame(() => {
    positionFrame = undefined;
    mount();
    positionLauncher();
  });
}
function startSite() {
  if (siteObserver) return;
  mount();
  siteObserver = new MutationObserver((records) => {
    if (
      records.every((r) =>
        (r.target as Element).closest?.(
          "#esplay-scout-root,.esplay-scout-inline",
        ),
      )
    )
      return;
    queuePosition();
  });
  siteObserver.observe(document.body, { subtree: true, childList: true });
  window.addEventListener("resize", queuePosition);
  window.addEventListener("scroll", queuePosition, {
    passive: true,
    capture: true,
  });
  navigation = setInterval(() => {
    if (location.pathname !== sitePath) {
      sitePath = location.pathname;
      void refresh(true);
    }
  }, 750);
}
window.addEventListener("pagehide", () => {
  clearInterval(navigation);
  railObserver?.disconnect();
  railObserver = undefined;
  observedRail = undefined;
  siteObserver?.disconnect();
  siteObserver = undefined;
  window.removeEventListener("resize", queuePosition);
  window.removeEventListener("scroll", queuePosition, true);
  if (positionFrame !== undefined) cancelAnimationFrame(positionFrame);
  positionFrame = undefined;
  stopLobby();
  ui?.remove();
  ui = undefined;
  root = undefined;
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    startSite();
    void refresh(true);
  }
});

chrome.storage?.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.esplayScoutSettings) {
    settings = normalize(changes.esplayScoutSettings.newValue);
    generation++;
    controller?.abort();
    clearRows();
    schedule();
  }
});

void (async () => {
  try {
    const saved = await chrome.storage?.local.get("esplayScoutSettings");
    settings = normalize(saved?.esplayScoutSettings);
  } catch {}
  startSite();
  await refresh();
})();
