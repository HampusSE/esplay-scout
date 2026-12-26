import { routeKey } from "./match-route";
import { element } from "./dom";
import { steam64, type Meta } from "./identity";
import tokens from "../shared/design.css";

type Link = { esplay_id: string; player_id: string; source_url: string };
type Job = {
  match_id: string;
  status: string;
  reason?: string;
  lease?: string;
};
type Send = <T>(message: unknown) => Promise<T>;
const matchId = /^[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}$/;

function wait(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, 2000);
    signal.addEventListener("abort", done, { once: true });
  });
}

async function esplay(
  path: string,
  signal: AbortSignal,
  body?: URLSearchParams,
) {
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) request.abort();
  const timer = setTimeout(abort, 12000);
  try {
    const response = await fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      body,
      credentials: "same-origin",
      signal: request.signal,
    });
    if (response.status === 401)
      throw Error("Logga in på Esplay för att hämta demos");
    if (response.status === 403)
      throw Error(
        "Esplay nekade hämtningen. Kontrollera åtkomst och abonnemang.",
      );
    if (response.status === 429)
      throw Error(
        "Ditt Esplay-kontos kvot eller anropsgräns är nådd. Försök senare. Sparad scouting visas som vanligt.",
      );
    if (!response.ok)
      throw Error(
        "Esplay kunde inte slutföra hämtningen (" + response.status + ")",
      );
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export class TeamDemos {
  private context = "";
  private meta: Meta = { users: [] };
  private map?: string;
  private mapName = "";
  private currentMatch = "";
  private task?: AbortController;
  private status = new Map<number, string>();
  private disconnected = false;
  setDisconnected(value: boolean) {
    if (value === this.disconnected) return;
    this.disconnected = value;
    this.render();
  }
  private controls = new Map<
    number,
    { host: HTMLElement; button: HTMLButtonElement; note: HTMLElement }
  >();
  constructor(
    private send: Send,
    private changed: () => void,
    private overview: (team: number) => void,
  ) {}

  update(
    meta: Meta,
    map: string | undefined,
    name: string,
    currentMatch: string,
  ) {
    const context = [
      currentMatch,
      map,
      ...meta.users.map((u) => `${u.id}:${u.team}`),
    ].join("|");
    if (context !== this.context) {
      this.task?.abort();
      this.task = undefined;
      this.clearPlans();
      this.status.clear();
      this.disconnected = false;
      this.context = context;
    }
    this.meta = meta;
    this.map = map;
    this.mapName = name;
    this.currentMatch = currentMatch;
    const headers = new Map<number, HTMLElement>();
    for (const heading of Array.from(
      document.querySelectorAll<HTMLElement>(
        "div,span,h2,h3,h4,strong,[role=heading]",
      ),
    )) {
      if (heading.childElementCount > 2 || heading.textContent!.length > 32)
        continue;
      const label = /^(?:Lag|Team)\s*([AB])$/i.exec(
        heading.textContent!.trim(),
      );
      if (
        !label ||
        heading.closest(
          "[data-fo-ui],.hs-panel,dialog,footer,nav,[hidden],[aria-hidden=true],button,a",
        )
      )
        continue;
      const team = label[1].toUpperCase() === "A" ? 1 : 2;
      if (
        !heading.getClientRects().length ||
        getComputedStyle(heading).visibility === "hidden"
      )
        continue;
      // Prefer the actual label over a flex wrapper with the same text.
      const current = headers.get(team);
      if (
        !current ||
        (current.contains(heading) &&
          current.tagName === "DIV" &&
          !current.matches("[role=heading]"))
      )
        headers.set(team, heading);
    }
    for (const [team, ui] of this.controls) {
      if (
        headers.get(team) !== ui.host.previousElementSibling ||
        !ui.host.isConnected
      ) {
        ui.host.remove();
        this.controls.delete(team);
      }
    }
    for (const [team, heading] of headers) {
      if (this.controls.has(team)) continue;
      const host = element("span");
      host.className = "esplay-scout-team-actions";
      host.style.cssText =
        "display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;max-width:100%;vertical-align:middle;";
      const root = host.attachShadow({ mode: "open" });
      const style = element("style");
      style.textContent =
        tokens +
        `
          :host {font:12px/1.35 "Segoe UI",sans-serif;color:var(--muted)}
          button {font:600 12px/1.2 "Segoe UI",sans-serif;border:1px solid #ffffff20;background:#16181ee6;color:#e3e5e9;border-radius:8px;display:inline-flex;align-items:center;gap:6px;min-height:29px;padding:5px 9px;white-space:nowrap;cursor:pointer}
          .overview {color:#ebd5af;background:#302a22;border-color:#cfb07640}
          .overview::before {content:"";width:11px;height:11px;border:1.5px solid currentColor;border-radius:50%;background:radial-gradient(circle,currentColor 1.5px,transparent 2px)}
          button:hover:not(:disabled) {background:#323640;border-color:#ffffff47}
          .overview:hover {background:#463c2e!important}
          button:focus-visible {outline-offset:2px}
          button:disabled {opacity:.65;cursor:default}
          small {font:12px/1.4 "Segoe UI",sans-serif;flex-basis:100%;max-width:280px;color:#dedfe3}
          button[hidden],small[hidden]{display:none}
          @media (max-width:1100px) {button{font-size:11px;padding:5px 7px}.overview::before{display:none}}
        `;
      const button = element("button");
      button.type = "button";
      const note = element("small");
      note.setAttribute("role", "status");
      note.setAttribute("aria-live", "polite");
      button.onclick = (event) => {
        if (event.isTrusted) void this.run(team);
      };
      const view = element("button", "Översikt");
      view.type = "button";
      view.className = "overview";
      view.setAttribute(
        "aria-label",
        "Matchöversikt för lag " + (team === 1 ? "A" : "B"),
      );
      view.onclick = () => this.overview(team);
      root.append(style, view, button, note);
      heading.after(host);
      this.controls.set(team, { host, button, note });
    }
    this.render();
  }
  get hasControls() {
    return this.controls.size > 0;
  }
  private render() {
    for (const [team, ui] of this.controls) {
      const label = team === 1 ? "A" : "B";
      if (ui.button.textContent !== "Hämta demos") {
        ui.button.textContent = "Hämta demos";
        ui.button.setAttribute("aria-label", "Hämta demos från Lag " + label);
      }
      ui.button.hidden = this.disconnected && !this.task;
      ui.note.hidden = ui.button.hidden || !this.status.get(team);
      ui.button.disabled =
        !this.map ||
        !!this.task ||
        !this.meta.users.some((u) => u.team === team);
      ui.button.title = this.map
        ? `En tillgänglig ${this.mapName}-demo per spelare. Esplays åtkomst och kvoter gäller.`
        : "Inväntar kartval";
      const text =
        this.status.get(team) ||
        (!this.map ? "Inväntar kartval" : "1 demo/spelare · " + this.mapName);
      if (ui.note.textContent !== text) ui.note.textContent = text;
    }
  }
  private async findDemos(
    team: number,
    signal: AbortSignal,
    check: () => void,
    say: (text: string) => void,
  ) {
    const mapId = this.meta.map_id,
      currentMatch = this.currentMatch;
    const people = [
      ...new Map(
        this.meta.users
          .filter((u) => u.team === team && Number.isSafeInteger(u.id))
          .map((u) => [u.id, u]),
      ).values(),
    ].slice(0, 5);
    let unavailable = 0;
    const selected = new Map<string, Link[]>();
    for (const [index, user] of people.entries()) {
      say(`Söker ${this.mapName}-matcher: ${index + 1}/${people.length}`);
      const profile = await esplay(
        "profile/get?" +
          new URLSearchParams({
            id: String(user.id),
            steam: "1",
            game_id: "1",
          }),
        signal,
      );
      check();
      if (
        profile.id !== user.id ||
        typeof profile.username !== "string" ||
        !profile.username
      )
        throw Error("Esplays profil kunde inte verifieras");
      const player_id = steam64(profile.steamid);
      const history = await esplay(
        "profile/matches/list?" +
          new URLSearchParams({
            id: String(user.id),
            map_id: String(mapId),
            limit: "10",
            max_timestamp: "0",
            flags: "0",
          }),
        signal,
      );
      check();
      if (!Array.isArray(history))
        throw Error("Esplays matchhistorik kunde inte läsas");
      const latest = history.find(
        (row) =>
          matchId.test(row.id) &&
          row.id !== currentMatch &&
          row.map_id === mapId &&
          Number.isSafeInteger(row.flags) &&
          (BigInt(row.flags) & 128n) !== 0n,
      );
      if (!latest) {
        unavailable++;
        continue;
      }
      const links = selected.get(latest.id) || [];
      links.push({
        esplay_id: String(user.id),
        player_id,
        source_url:
          "https://esplay.com/u/" + encodeURIComponent(profile.username),
      });
      selected.set(latest.id, links);
    }
    return { selected, unavailable };
  }

  private plans = new Map<
    number,
    {
      controller: AbortController;
      ids: Set<string>;
      context: string;
    }
  >();
  private clearPlans() {
    for (const plan of this.plans.values()) plan.controller.abort();
    this.plans.clear();
  }
  async browser(message: {
    type: string;
    match: string;
    team: number;
    id?: string;
  }) {
    if (
      !this.map ||
      this.currentMatch !== message.match ||
      ![1, 2].includes(message.team)
    )
      throw Error("Lobbyn har ändrats.");
    if (message.type === "browserPlan") {
      this.plans.get(message.team)?.controller.abort();
      const plan = {
        controller: new AbortController(),
        ids: new Set<string>(),
        context: this.context,
      };
      this.plans.set(message.team, plan);
      const check = () => {
        if (
          this.plans.get(message.team) !== plan ||
          plan.context !== this.context ||
          plan.controller.signal.aborted
        )
          throw Error("Kartvalet har ändrats.");
      };
      const { selected, unavailable } = await this.findDemos(
        message.team,
        plan.controller.signal,
        check,
        () => {},
      );
      check();
      const items = Array.from(selected, ([id, links]) => ({
        id,
        players: links.map((link) => ({
          steam: link.player_id,
          name:
            this.meta.users.find((u) => String(u.id) === link.esplay_id)
              ?.username || "Spelare",
        })),
      }));
      plan.ids = new Set(selected.keys());
      return { map: this.map, name: this.mapName, items, unavailable };
    }
    const plan = this.plans.get(message.team);
    if (
      !message.id ||
      !plan ||
      plan.context !== this.context ||
      !plan.ids.delete(message.id)
    )
      throw Error("Öppna lagets demolista igen.");
    const url = await esplay(
      "match/demo/download",
      plan.controller.signal,
      new URLSearchParams({ id: message.id }),
    );
    if (this.plans.get(message.team) !== plan || typeof url !== "string")
      throw Error("Demolänken saknas.");
    return { url };
  }

  private async run(team: number) {
    if (this.task || !this.map) return;
    const task = new AbortController();
    this.task = task;
    const context = this.context,
      map = this.map,
      path = routeKey();
    const check = () => {
      if (
        task.signal.aborted ||
        context !== this.context ||
        routeKey() !== path
      )
        throw Error("Kartvalet eller lobbyn ändrades");
    };
    const say = (text: string) => {
      check();
      this.status.set(team, text);
      this.render();
    };
    let central = false;
    const send = <T>(message: Record<string, unknown>) =>
      this.send<T>({
        ...message,
        ...(central ? { analysisMode: "central" } : {}),
      });
    try {
      say("Kontrollerar analystjänsten…");
      const connection = await send<{
        local: boolean;
        central?: boolean;
        centralConsent?: boolean;
        browser?: boolean;
      }>({
        type: "connectionStatus",
      });
      check();
      central = connection.central === true;
      if (
        connection.browser &&
        !connection.local &&
        (!central || !connection.centralConsent)
      ) {
        await send({ type: "teamLibrary", team, match: this.currentMatch });
        say("Välj matcher i demobiblioteket.");
        return;
      }
      if (connection.browser && connection.local && !connection.centralConsent)
        central = false;
      if (central && !connection.centralConsent)
        throw Error(
          "Godkänn central demoanalys under Scout → Profil och delning först.",
        );
      if (!central && !connection.local)
        throw Error(
          "Ingen analystjänst är tillgänglig just nu. Sparad molnscouting visas som vanligt.",
        );
      const state = await send<{ options: { paused: boolean } }>({
        type: "pipelineStatus",
      });
      check();
      if (state.options.paused)
        throw Error("Analyskön är pausad. Återuppta den i dashboarden.");
      const { selected, unavailable } = await this.findDemos(
        team,
        task.signal,
        check,
        say,
      );
      const jobs = new Set<string>();
      let reused = 0,
        downloaded = 0;
      for (const [match_id, links] of selected) {
        say(`Förbereder ${jobs.size + 1}/${selected.size} unika matcher…`);
        let job = await send<Job>({
          type: "pipelinePrepareLatest",
          data: { match_id, map, links },
        });
        check();
        const downloadDeadline = Date.now() + 15 * 60 * 1000;
        while (job.status === "waiting_turn") {
          say("Inväntar pågående demohämtning…");
          if (Date.now() > downloadDeadline)
            throw Error(
              "En tidigare hämtning tar lång tid. Kontrollera analyskön.",
            );
          await wait(task.signal);
          check();
          job = await send<Job>({
            type: "pipelinePrepareLatest",
            data: { match_id, map, links },
          });
          check();
        }
        if (["paused", "cancelled"].includes(job.status))
          throw Error(
            "En matchimport är pausad eller avbruten. Återuppta den i dashboarden.",
          );
        if (job.status === "complete") {
          reused++;
          jobs.add(match_id);
          continue;
        }
        if (job.status === "awaiting_link" && job.lease) {
          try {
            // One authorized request, no automatic retry. The signed URL stays in memory.
            const url = await esplay(
              "match/demo/download",
              task.signal,
              new URLSearchParams({ id: match_id }),
            );
            check();
            if (typeof url !== "string" || !url.startsWith("https://"))
              throw Error("Esplay lämnade ingen tillgänglig demolänk");
            await send<Job>({
              type: "pipelineDownload",
              data: { match_id, url, lease: job.lease },
            });
            check();
            downloaded++;
          } finally {
            await send({
              type: "pipelineReleaseLatest",
              data: { match_id, lease: job.lease },
            }).catch(() => {});
          }
        }
        jobs.add(match_id);
      }
      this.changed();
      if (!jobs.size) {
        say(
          "Ingen tillgänglig demo på vald karta bland spelarnas 10 senaste kartmatcher.",
        );
        return;
      }
      const deadline = Date.now() + 15 * 60 * 1000;
      let lastComplete = -1;
      while (true) {
        check();
        const { jobs: all } = await send<{ jobs: Job[] }>({
          type: "pipelineStatus",
        });
        check();
        const relevant = all.filter((job) => jobs.has(job.match_id));
        const complete = relevant.filter(
          (job) => job.status === "complete",
        ).length;
        if (complete !== lastComplete) {
          lastComplete = complete;
          this.changed();
        }
        const failed = relevant.filter((job) =>
          ["failed", "waiting_file", "paused", "cancelled"].includes(
            job.status,
          ),
        );
        if (failed.length)
          throw Error(
            `${complete}/${jobs.size} matcher klara. ${failed.length} hämtningar/importer kunde inte slutföras. Se analyskön.`,
          );
        say(
          `${complete}/${jobs.size} matcher klara · ${reused} återanvända · ${downloaded} hämtade${unavailable ? ` · ${unavailable} spelare saknar demo` : ""}`,
        );
        if (complete === jobs.size) break;
        if (Date.now() > deadline) {
          say("Analysen fortsätter i bakgrunden. Se status i dashboarden.");
          break;
        }
        await wait(task.signal);
      }
    } catch (error) {
      if (context === this.context) {
        this.status.set(team, (error as Error).message);
        this.render();
        this.changed();
      }
    } finally {
      if (this.task === task) {
        this.task = undefined;
        this.render();
      }
    }
  }
  clear() {
    this.clearPlans();
    this.task?.abort();
    this.task = undefined;
    this.context = "";
    this.status.clear();
    for (const ui of this.controls.values()) ui.host.remove();
    this.controls.clear();
  }
}
