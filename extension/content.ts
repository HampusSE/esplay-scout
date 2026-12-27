import { matchId, routeKey } from "./match-route";
import { mapId, vetoMaps } from "./history";
import { MatchBrief, type Entry } from "./brief";
import { evidence, quality, type Scout } from "./evidence";
import { roster, overtime, type Slot } from "./roster";
import briefCss from "./brief.css";

import { element } from "./dom";
import { TeamDemos } from "./team-demos";
import { showSettings } from "./settings-panel";
import tokens from "../shared/design.css";

import { defaults, normalize, type Settings } from "./settings";

import {
  SessionIdentity,
  LobbyIdentities,
  ownTeam,
  type Meta,
} from "./identity";
const sessionIdentity = new SessionIdentity();
const teamDemos = new TeamDemos(
  send,
  () => {
    invalidateReports();
    schedule();
  },
  (team) => {
    if (root) brief.open(root, team);
  },
);

const brief = new MatchBrief({
  side: changeSide,
  detail: ({ user, report }) => {
    if (report) detail(report, currentMap, user.username);
  },
  settings: openSettings,
  demos: (team) => {
    const match = matchId();
    if (match && currentMap && currentPath === routeKey() && settings.enabled)
      void send({ type: "teamLibrary", team, match }).catch(openSettings);
  },
  connect: () => void send({ type: "dashboard" }).catch(() => {}),
});
let currentMap: string | undefined;
let activeRoster = "";
let retryAfter = 0;
const signatures = new WeakMap<HTMLElement, string>();
const bindings = new WeakMap<HTMLElement, HTMLAnchorElement>();
let settings: Settings = { ...defaults },
  metadata: Meta | null = null,
  lastMetadata = 0,
  currentPath = "",
  generation = 0;

let maps: Record<string, { esplay_id: number; name: string }> = {};

const identities: Record<string, string> = {};
const lobbyIdentities = new LobbyIdentities(identities, () => {
  schedule();
  if (!settings.selfSteamId && settings.selfId && identities[settings.selfId]) {
    settings = normalize({
      ...settings,
      selfSteamId: identities[settings.selfId],
      selfId: "",
    });
    void chrome.storage?.local.set({ esplayScoutSettings: settings });
  }
});

const cache = new Map<string, { at: number; data: Scout }>();

const inflight = new Map<string, Promise<Scout>>();
let disconnectedUntil = 0;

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

:host{all:initial;font-family:"Segoe UI Variable Text","Segoe UI",Tahoma,sans-serif;color:var(--text);color-scheme:dark}button{font:inherit}button:hover{background:var(--surface-hover)}

.launcher{width:100%;height:100%;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);color:var(--accent);display:flex;align-items:center;justify-content:center;gap:7px;font-size:12px;font-weight:600}.launcher svg{width:20px;height:20px}

.dialog{color:var(--text);color-scheme:dark;width:min(390px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-lg);padding:20px;box-shadow:0 16px 60px #0008;animation:appear 150ms var(--ease)}

.dialog::backdrop{background:#0006}.header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}h2{font-size:18px;margin:0}h3{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--accent);margin:22px 0 10px}p{font-size:12px;color:var(--muted)}label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;padding:8px 0}select{max-width:155px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px}input{appearance:none;flex-shrink:0;width:28px;height:16px;border:1px solid var(--subtle);border-radius:10px;background:var(--bg);position:relative;cursor:pointer}input::after{content:'';position:absolute;left:3px;top:3px;width:8px;height:8px;border-radius:50%;background:var(--muted);transition:transform 140ms var(--ease)}input:checked{background:var(--accent);border-color:var(--accent)}input:checked::after{background:var(--accent-text);transform:translateX(12px)}button.close{padding:4px 9px;border-radius:6px;font-size:20px}.actions{display:flex;flex-wrap:wrap;gap:8px}.actions button{font-size:12px}.status{border-top:1px solid var(--line);margin-top:18px;padding-top:10px}dl{font-size:12px}dt{color:var(--muted);margin-top:12px}dd{margin:3px 0;color:var(--text)}@keyframes appear{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}

` +
  briefCss;

function visible(e: Element) {
  return e.getClientRects().length > 0;
}

function inspect() {
  return {
    url: location.origin + location.pathname,
    match: matchId(),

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
          reject(Error(response?.error || "Databasen kunde inte nås"));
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
  if (Date.now() < disconnectedUntil) throw Error("Anslut Scout");
  const request: Promise<Scout> = send<Scout>({
    type: "scout",
    player_id: id,
    map,
    side: settings.side,
  })
    .then((data) => {
      if (
        !data ||
        typeof data.status !== "string" ||
        typeof data.text !== "string"
      )
        throw Error("Ogiltigt svar");
      if (inflight.get(key) !== request) return data;
      if (cache.size >= 200) cache.delete(cache.keys().next().value!);
      disconnectedUntil = 0;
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
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

function detail(result: Scout, map: string | undefined, username: string) {
  if (result.status === "connection_required") {
    void send({ type: "dashboard" });
    return;
  }
  if (!root || !settings.details) return;
  root.querySelector("#esplay-scout-detail")?.remove();
  const dialog = element("dialog");
  dialog.id = "esplay-scout-detail";
  dialog.className = "dialog player";
  dialog.setAttribute("aria-label", "Scouting för " + username);
  const header = element("div");
  header.className = "header";
  const name = element("div");
  name.append(
    element(
      "small",
      (maps[map || ""]?.name || "Ingen karta vald").toUpperCase() +
        "   /   " +
        settings.side.toUpperCase(),
    ),
    element("h2", username),
  );
  const close = element("button", "×");
  close.className = "close";
  close.setAttribute("aria-label", "Stäng spelarvy");
  close.onclick = () => dialog.close();
  header.append(name, close);
  dialog.append(header, evidence(result));
  if (!root.querySelector("#esplay-scout-brief[open]")) {
    const all = element("button", "Visa matchöversikt");
    all.className = "button button-secondary";
    all.onclick = () => {
      dialog.close();
      if (root) brief.open(root);
    };
    dialog.append(all);
  }
  root.append(dialog);
  dialog.showModal();
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
}
function changeSide(value: string, force = false) {
  const next = value === "t" ? "t" : "ct";
  if (force) invalidateReports();
  if (next !== settings.side || force) {
    generation++;
    controller?.abort();
    settings.side = next;
    clearRows();
    root?.querySelector("#esplay-scout-detail")?.remove();
    if (metadata)
      showBrief(
        metadata,
        roster(metadata.users).map(({ user }) => ({ user })),
      );
    if (force) lastMetadata = 0;
    void refresh(force);
  }
}
function invalidateReports() {
  disconnectedUntil = 0;
  cache.clear();
  inflight.clear();
  void send({ type: "clearScoutCache" }).catch(() => {});
}
function showBrief(meta: Meta, entries: Entry[]) {
  const own = ownTeamFor(meta);
  const allowed = entries.filter(({ user }) =>
    own === undefined
      ? settings.teammates || settings.opponents
      : own === user.team
        ? settings.teammates
        : settings.opponents,
  );
  brief.update({
    match: matchId() || "",
    mapId: meta.map_id,
    size: meta.size,
    self: sessionIdentity.id ? Number(sessionIdentity.id) : undefined,
    pool: meta.pool || [],
    users: allowed.map(({ user }) => ({
      id: user.id,
      team: user.team,
      username: user.username,
    })),
    entries: allowed.filter(({ report }) => {
      return (
        settings.insufficient ||
        !report ||
        ["ready", "single_match"].includes(report.status)
      );
    }),
    side: settings.side,
    own,
    details: settings.details,
    tags: settings.tags,
    map:
      maps[currentMap || ""]?.name ||
      (meta.map_id ? "Kartan saknar stöd" : "Inväntar kartval"),
  });
}

function ownTeamFor(meta: Meta) {
  return ownTeam(meta, settings, identities, sessionIdentity.id);
}
let lastPlanKey = "",
  lastPlanAt = 0,
  pipelineText = "";
async function updatePipeline(meta: Meta, map: string | undefined) {
  if (!settings.automatic) return;
  const ownTeam = ownTeamFor(meta);
  if (!ownTeam) {
    pipelineText =
      "Ditt konto kunde inte identifieras i lobbyn. Kontrollera att du är inloggad på Esplay eller koppla Steam-profilen. Tillgänglig scouting visas ändå.";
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
    target: 10,
    refresh_old: true,
    current_only: true,
  };
  const key = JSON.stringify([matchId(), data]);
  if (key === lastPlanKey && Date.now() - lastPlanAt < 30000) return;
  lastPlanKey = key;
  lastPlanAt = Date.now();
  try {
    const result = await send<{
      jobs: { status: string }[];
      unlinked_players?: string[];
      history_status: string;
      reason: string;
    }>({ type: "pipelinePlan", data });
    if (key !== lastPlanKey) return;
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
    if (key !== lastPlanKey) return;
    pipelineText =
      "Importkön kunde inte nås. Sparad scouting visas fortfarande.";
    lastPlanAt = Date.now();
  }
}

function place(
  { anchor, container }: Slot,
  result: Scout,
  map: string | undefined,
  username: string,
  multiple: boolean,
) {
  let host = container.querySelector<HTMLElement>(
    ":scope > .esplay-scout-inline",
  );
  if (
    (multiple &&
      (result.status === "connection_required" ||
        (result.status === "missing" &&
          !result.reason &&
          !result.notice &&
          teamDemos.hasControls))) ||
    result.status === "empty_library" ||
    (!settings.insufficient &&
      !["ready", "single_match"].includes(result.status))
  ) {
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

  bindings.set(host, anchor);
  const compact =
    settings.layout === "compact" ||
    enhancer() ||
    container.getBoundingClientRect().width < 300;

  const tags = settings.tags
    ? (result.tags?.length
        ? result.tags
        : (result.reason === "identity_unlinked"
            ? "Steam-koppling saknas"
            : result.text
          ).split(" · ")
      )
        .slice(0, Math.min(Number(settings.maxTags), compact ? 2 : 3))
        .join(" · ")
    : "Scouting";

  const label =
    (map ? settings.side.toUpperCase() + " · " : "") +
    tags +
    (quality(result) ? " · " + quality(result) : "");

  const signature = JSON.stringify([
    label,
    username,
    map,
    settings.side,
    compact,
    settings.size,
    settings.details,
    settings.rounds,
    settings.confidence,
    result,
  ]);
  if (signatures.get(host) === signature) return;
  signatures.set(host, signature);

  const shadow = host.shadowRoot!;
  shadow.replaceChildren();
  const style = element("style");
  style.textContent =
    tokens +
    `:host{all:initial;display:block;min-width:0}button{font:${settings.size}px/1.5 "Segoe UI Variable Text","Segoe UI",Tahoma,sans-serif;color:var(--muted);padding:0;text-align:left;max-width:100%;display:-webkit-box;-webkit-line-clamp:${compact || settings.rounds || settings.confidence ? 1 : 2};-webkit-box-orient:vertical;overflow:hidden}button:hover{color:var(--accent)}small{font:10px/1.5 "Segoe UI Variable Text","Segoe UI",Tahoma,sans-serif;color:var(--subtle);display:block}`;
  const button = element("button", label + (settings.details ? " ›" : ""));
  button.type = "button";
  button.disabled =
    !settings.details && result.status !== "connection_required";
  button.title = label;
  button.onclick = (event) => {
    event.stopPropagation();
    detail(result, map, username);
  };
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

function openSettings() {
  if (!root) return;
  showSettings(root, {
    overview: brief.available
      ? () => {
          if (root) brief.open(root);
        }
      : undefined,
    settings: () => settings,
    apply: (next) => {
      settings = normalize(next);
      generation++;
      controller?.abort();
      void chrome.storage?.local.set({ esplayScoutSettings: settings });
    },
    refresh: schedule,
    clearRows,
    clearCache: () => {
      invalidateReports();
      lastMetadata = 0;
    },
    status: () => connection + " · " + updated,
    pipeline: () => pipelineText,
    onboarding: () => send({ type: "onboarding" }),
    dashboard: () => send({ type: "dashboard" }),
  });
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
    'all:initial;position:fixed;z-index:2147483000;display:block;width:50px;height:50px;font:14px/1.5 "Segoe UI Variable Text","Segoe UI",Tahoma,sans-serif;color:#ececea;';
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
  button.onclick = () => {
    if (
      root &&
      (overtime() ||
        brief.summary.needsConnection ||
        (!teamDemos.hasControls && brief.summary.players > 1)) &&
      brief.open(root)
    )
      return;
    openSettings();
  };
  root.append(style, button);
  document.body.append(ui);
  positionLauncher();
}

let refreshRunning = false,
  refreshKey = "",
  refreshSerial = 0,
  refreshAgain = false,
  forceAgain = false;
function selectedMap(meta: Meta) {
  return Object.entries(maps).find(
    ([, map]) => map.esplay_id === meta.map_id,
  )?.[0];
}
async function refresh(force = false) {
  const key = routeKey() + "|" + JSON.stringify(settings);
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
    const path = routeKey(),
      match = matchId();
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
    if (!settings.enabled) {
      clearRows();
      brief.clear();
      activeRoster = "";
      root?.querySelector("#esplay-scout-detail")?.remove();
      teamDemos.clear();
      lobbyIdentities.stop();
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
      if (
        epoch !== generation ||
        routeKey() !== path ||
        Date.now() < retryAfter
      )
        return;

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
          if ([401, 403, 429].includes(response.status)) {
            const retry = response.headers.get("Retry-After");
            const until =
              retry && /^\d+$/.test(retry)
                ? Date.now() + Number(retry) * 1000
                : Date.parse(retry || "");
            if (epoch === generation)
              retryAfter = Math.max(Date.now() + 60000, until || 0);
          }
          if (!response.ok) throw Error();
          const data = await response.json();
          if (epoch !== generation || routeKey() !== path) return;
          metadata = {
            map_id: mapId(data.map_id),
            size: mapId(data.size),
            pool: vetoMaps(data.map_pool, data.map_bans, maps),
            users: Array.isArray(data.users) ? data.users : [],
          };
          lastMetadata = Date.now();
        } finally {
          clearTimeout(timeout);
        }
      }

      const meta = metadata!;
      const identity = sessionIdentity.refresh();
      // Give a fast account lookup a chance to label the teams before the first paint.
      if (!brief.available && !ownTeamFor(meta)) {
        await Promise.race([
          identity,
          new Promise((resolve) => setTimeout(resolve, 180)),
        ]);
        if (epoch !== generation || routeKey() !== path) return;
      }
      const selected = selectedMap(meta);
      const own = ownTeamFor(meta);
      const players = roster(meta.users).filter(({ user }) =>
        own === undefined
          ? settings.teammates || settings.opponents
          : own === user.team
            ? settings.teammates
            : settings.opponents,
      );
      const rosterKey = JSON.stringify([
        path,
        meta.map_id,
        settings.side,
        players.map(({ user }) => [user.id, user.username, user.team]),
      ]);
      const changed = rosterKey !== activeRoster;
      if (changed) {
        activeRoster = rosterKey;
        currentMap = selected;
        clearRows();
        root?.querySelector("#esplay-scout-detail")?.remove();
      }
      const slots = new Set(players.map((p) => p.slot?.container));
      for (const host of Array.from(
        document.querySelectorAll<HTMLElement>(".esplay-scout-inline"),
      )) {
        if (
          !host.parentElement ||
          !slots.has(host.parentElement) ||
          !bindings.get(host)?.isConnected
        )
          host.remove();
      }
      const entries: Entry[] = players.map(({ user }) => ({ user }));
      if (changed || !brief.available) showBrief(meta, entries);
      teamDemos.update(meta, selected, maps[selected || ""]?.name || "", match);
      const current = () => epoch === generation && routeKey() === path;
      void identity.then(() => {
        if (!current()) return;
        if (ownTeamFor(meta) !== own) {
          showBrief(meta, entries);
          schedule();
        }
        if (selected && ownTeamFor(meta)) void updatePipeline(meta, selected);
      });
      const waitForMap = !selected && (!!meta.map_id || settings.mapOnly);
      if (!waitForMap) {
        void lobbyIdentities.refresh(meta.users).catch(() => {});
        if (selected) void updatePipeline(meta, selected);
      }
      await Promise.all(
        players.map(async ({ user, slot }, index) => {
          const id = identities[String(user.id)] || "esplay:" + user.id;
          let report: Scout;
          if (waitForMap) {
            report = meta.map_id
              ? { status: "unsupported", text: "Kartan saknar stöd" }
              : { status: "waiting", text: "Inväntar kartval" };
          } else
            try {
              report = await getScout(id, selected);
              if (
                !identities[String(user.id)] &&
                report.reason === "identity_unlinked"
              ) {
                report = {
                  ...report,
                  reason: "identity_lookup",
                  text: lobbyIdentities.searching(user.id)
                    ? "Söker Steam-koppling…"
                    : "Steam-kopplingen kunde inte hämtas",
                  tags: [],
                };
              }
            } catch (error) {
              if (!current()) return;
              setStatus(false);
              const previous = cache.get(
                [id, selected, settings.side].join("|"),
              )?.data;
              const login = (error as Error).message.includes("Anslut Scout");
              if (login && Date.now() >= disconnectedUntil)
                disconnectedUntil = Date.now() + 15000;
              report = previous
                ? { ...previous, notice: "Uppdatering misslyckades" }
                : login
                  ? {
                      status: "connection_required",
                      text: "Öppna demobiblioteket",
                    }
                  : { status: "offline", text: "Scoutingdatabasen är offline" };
            }
          if (!current()) return;
          if (own === undefined && (!settings.teammates || !settings.opponents))
            report = {
              ...report,
              notice: report.notice || "Lag ej identifierat",
            };
          entries[index].report = report;
          if (changed) showBrief(meta, entries);
          if (
            slot?.anchor.isConnected &&
            slot.container.contains(slot.anchor) &&
            slot.anchor.textContent?.trim().toLowerCase() ===
              user.username.toLowerCase() &&
            !slot.anchor.closest(".hs-anchor")
          )
            place(slot, report, selected, user.username, players.length > 1);
        }),
      );
      if (current()) {
        teamDemos.setDisconnected(
          entries.length > 0 &&
            entries.every((e) => e.report?.status === "connection_required"),
        );
        showBrief(meta, entries);
      }
    } catch {
      if (epoch === generation) {
        clearRows();
        teamDemos.clear();
        brief.clear();
        root?.querySelector("#esplay-scout-detail")?.remove();
        metadata = null;
        if (!controller?.signal.aborted)
          retryAfter = Math.max(retryAfter, Date.now() + 3000);
      }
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
  if (pending && !force) return;
  clearTimeout(pending);
  pending = setTimeout(() => {
    pending = undefined;
    void refresh(force);
  }, 180);
}

const ownedSelector =
  "#esplay-scout-root,.esplay-scout-inline,.esplay-scout-team-actions,[data-fo-ui]";
function externalChange(records: MutationRecord[]) {
  return records.some((r) => {
    if ((r.target as Element).closest?.(ownedSelector)) return false;
    // Ignore text-only clocks and chat counters. Reused links are checked separately.
    if (
      r.type === "attributes" ||
      (r.target as Element).closest?.('a[href*="/u/"]')
    )
      return true;
    return (
      Array.from(r.addedNodes).some(
        (n) =>
          n instanceof Element &&
          !n.matches(".esplay-scout-inline,.esplay-scout-team-actions"),
      ) || Array.from(r.removedNodes).some((n) => n instanceof Element)
    );
  });
}

function startLobby() {
  observer = new MutationObserver((records) => {
    if (externalChange(records)) schedule();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["href"],
  });
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 1500);
}

function stopLobby() {
  activeRoster = "";
  currentMap = undefined;
  lastPlanKey = "";
  pipelineText = "";
  brief.clear();
  teamDemos.clear();
  lobbyIdentities.stop();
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
  pending = undefined;
  clearRows();
  root?.querySelector("#esplay-scout-detail")?.remove();
  metadata = null;
  lastMetadata = 0;
  currentPath = "";
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === "browserPlan" || message?.type === "browserLink") {
    if (
      !settings.enabled ||
      message.match !== matchId() ||
      routeKey() !== currentPath
    ) {
      reply({ error: "Lobbyn är inte längre öppen." });
      return;
    }
    void teamDemos.browser(message).then(reply, (e) =>
      reply({
        error: e instanceof Error ? e.message : "Matchen kunde inte läsas.",
      }),
    );
    return true;
  }
  if (message?.type === "inspect") reply(inspect());
  if (message?.type === "matchSummary")
    reply({
      match: matchId(),
      limited: Date.now() < retryAfter,
      enabled: settings.enabled,
      side: settings.side,
      ...brief.summary,
    });
  if (message?.type === "openBrief")
    reply({
      ok:
        !!root &&
        settings.enabled &&
        currentPath === routeKey() &&
        (!message.match || message.match === matchId()) &&
        brief.open(
          root,
          message.team === 1 || message.team === 2 ? message.team : undefined,
        ),
    });
  if (message?.type === "refresh") {
    if (!matchId() || !settings.enabled || Date.now() < retryAfter) {
      reply({ ok: false });
      return;
    }
    changeSide(message.side, true);
    reply({ ok: true });
  }
});

// Site-wide settings have their own lifecycle; leaving a lobby stops only scouting.
let siteObserver: MutationObserver | undefined,
  positionFrame: number | undefined;
const navigationEvents = (window as Window & { navigation?: EventTarget })
  .navigation;
let sitePath = routeKey(),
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
    if (externalChange(records)) queuePosition();
  });
  siteObserver.observe(document.body, { subtree: true, childList: true });
  window.addEventListener("resize", queuePosition);
  window.addEventListener("scroll", queuePosition, {
    passive: true,
    capture: true,
  });
  navigationEvents?.addEventListener("navigatesuccess", checkPath);
  navigation = setInterval(checkPath, 750);
}
function checkPath() {
  if (routeKey() !== sitePath) {
    sitePath = routeKey();
    void refresh(true);
  }
}
window.addEventListener("pagehide", () => {
  navigationEvents?.removeEventListener("navigatesuccess", checkPath);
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
  if (
    area === "local" &&
    (changes.esplayScoutSettings ||
      changes.scoutCloudConnection ||
      changes.scoutRecordings)
  ) {
    if (
      changes.scoutRecordings &&
      !changes.esplayScoutSettings &&
      !changes.scoutCloudConnection
    ) {
      generation++;
      cache.clear();
      inflight.clear();
      disconnectedUntil = 0;
      clearRows();
      root?.querySelector("#esplay-scout-detail")?.remove();
      schedule();
      return;
    }
    if (changes.esplayScoutSettings)
      settings = normalize(changes.esplayScoutSettings.newValue);
    disconnectedUntil = 0;
    cache.clear();
    inflight.clear();
    brief.clear();
    activeRoster = "";
    root?.querySelector("#esplay-scout-detail")?.remove();
    maps = {};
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
