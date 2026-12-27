import { LobbyHistory } from "./history";
import { matchForm, teamName, type Room, type FormView } from "./form";
import { quickRead } from "./reads";
import { element } from "./dom";
import { position, sample, share, quality, type Scout } from "./evidence";
import type { User } from "./identity";

export type Entry = { user: User; report?: Scout };
type State = Room & {
  map: string;
  side: string;
  entries: Entry[];
  details: boolean;
  tags: boolean;
};
type Actions = {
  side: (side: string) => void;
  detail: (entry: Entry) => void;
  settings: () => void;
  connect: () => void;
  demos?: (team: number) => void;
};

function group(label: string) {
  const box = element("div");
  box.className = "choices";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", label);
  return box;
}

function control(title: string, action: () => void, active?: boolean) {
  const b = element("button", title);
  b.type = "button";
  b.onclick = action;
  if (active != null) b.setAttribute("aria-pressed", String(active));
  return b;
}

function missingReports(visible: Entry[], side: string, canFetch: boolean) {
  if (!visible.length)
    return [
      "Inga spelare visas",
      "Kontrollera dina lagfilter i Inställningar.",
    ];
  const statuses = new Set(visible.map((e) => e.report?.status));
  if (statuses.has("unsupported"))
    return [
      "Kartan saknar stöd för rundanalys",
      "Du kan fortfarande jämföra tidigare resultat under Matchhistorik.",
    ];
  if (statuses.has("offline"))
    return [
      "Rapporterna gick inte att hämta",
      "Kontrollera anslutningen. Du kan fortfarande öppna Matchhistorik.",
    ];
  if (statuses.has("empty_library") || statuses.has("connection_required"))
    return [
      "Analysera en demo",
      canFetch
        ? "Välj lagets matcher eller öppna en fil i demobiblioteket. Resultaten visas här när analysen är klar."
        : "Välj Hämta demos vid ett lag i lobbyn eller öppna en fil i demobiblioteket.",
    ];
  return [
    "Inga rapporter för " + side.toUpperCase(),
    "Prova den andra sidan eller välj ett annat lag.",
  ];
}

export class MatchBrief {
  private state?: State;
  private history = new LobbyHistory();
  private view?: "reports" | "history";
  private formView: FormView = { filter: "all", playersOpen: false };
  private explicitTeam = false;
  private refreshView = () => {
    this.signature = "";
    if (this.dialog?.open && this.state) this.render();
  };
  private dialog?: HTMLDialogElement;
  private team?: number;
  private seconds = 20;
  private signature = "";
  constructor(private actions: Actions) {}
  get available() {
    return !!this.state;
  }
  get summary() {
    const entries = this.state?.entries ?? [];
    return {
      map: this.state?.map,
      pool:
        this.state?.pool.map(({ name, banned }) => ({ name, banned })) ?? [],
      players: this.state?.users.length ?? 0,
      roster:
        this.state?.users.map(({ id, username, team }) => ({
          id,
          username,
          team,
        })) ?? [],
      own: this.state?.own,
      waiting: this.state && !this.state.mapId,
      loading: entries.some((e) => !e.report),
      needsConnection: entries.some((e) =>
        ["connection_required", "empty_library"].includes(
          e.report?.status || "",
        ),
      ),
      offline: entries.some((e) => e.report?.status === "offline"),
      reports: entries.filter((e) => e.report?.metrics?.length).length,
    };
  }
  clear() {
    this.history.reset();
    this.formView = { filter: "all", playersOpen: false };
    this.view = undefined;
    this.explicitTeam = false;
    this.state = undefined;
    this.team = undefined;
    this.dialog?.close();
    this.dialog?.remove();
    this.dialog = undefined;
  }
  update(state: State) {
    if (!this.explicitTeam && this.state?.own !== state.own)
      this.team = undefined;
    if (this.state?.mapId !== state.mapId) {
      this.view = undefined;
      this.formView.filter = "all";
    }
    this.history.sync(state.match, state.users, state.size);
    this.state = state;
    if (this.dialog?.open) this.render();
  }
  open(root: ShadowRoot, team?: number) {
    if (!this.state) return false;
    if (team && this.state.users.some((u) => u.team === team)) {
      this.team = team;
      this.explicitTeam = true;
      this.view = undefined;
    }
    if (!this.dialog?.isConnected) {
      const dialog = element("dialog");
      this.dialog = dialog;
      dialog.className = "dialog brief";
      dialog.id = "esplay-scout-brief";
      dialog.setAttribute("aria-label", "Matchöversikt");
      root.append(dialog);
      this.signature = "";
    }
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    return true;
  }
  private render() {
    const d = this.dialog!,
      s = this.state!;
    const teams = [1, 2].filter((team) =>
      s.entries.some((e) => e.user.team === team),
    );
    if (!this.team || !teams.includes(this.team))
      this.team = teams.find((t) => t !== s.own) ?? teams[0];
    const visible = s.entries.filter((e) => e.user.team === this.team);
    const noReports =
      visible.length === 0 ||
      visible.every(
        (e) =>
          e.report &&
          [
            "connection_required",
            "empty_library",
            "offline",
            "unsupported",
            "missing",
            "waiting",
          ].includes(e.report.status),
      );
    const showHistory =
      !s.mapId || this.view === "history" || (!this.view && noReports);
    const canFetch =
      !!s.mapId &&
      !!this.team &&
      !!this.actions.demos &&
      noReports &&
      visible.length > 0 &&
      visible.every((e) =>
        ["empty_library", "missing", "connection_required"].includes(
          e.report?.status ?? "",
        ),
      );
    const signature = JSON.stringify([
      s.pool,
      s.size,
      s.self,
      s.users.map((u) => [u.id, u.team, u.username]),
      showHistory,
      canFetch,
      teams,
      s.map,
      s.side,
      s.own,
      s.tags,
      s.details,
      this.team,
      this.seconds,
      showHistory ? [] : visible,
    ]);
    if (this.signature === signature) return;
    this.signature = signature;
    const active = (d.getRootNode() as ShadowRoot).activeElement;
    const focus =
      active && d.contains(active)
        ? active.getAttribute("aria-label") || active.textContent
        : null;
    const scroll = d.scrollTop;
    const expanded = Array.from(
      d.querySelectorAll<HTMLDetailsElement>(".map-form details[open]"),
    ).map((row) => row.dataset.map);
    const openGroups = Array.from(
      d.querySelectorAll<HTMLDetailsElement>(".pairs details[open]"),
    ).map((row) => row.dataset.group);
    const header = element("div");
    header.className = "header";
    const title = element("div");
    title.append(
      element("small", "SCOUT   /   MATCHÖVERSIKT"),
      element("h2", s.mapId ? s.map : "Kartval"),
    );
    const close = control("×", () => d.close());
    close.className = "close";
    close.setAttribute("aria-label", "Stäng matchöversikt");
    const tabs = group("Matchvy");
    tabs.classList.add("views");
    if (s.mapId) {
      tabs.append(
        control(
          "Rundstart",
          () => {
            this.view = "reports";
            this.render();
          },
          !showHistory,
        ),
        control(
          "Matchhistorik",
          () => {
            this.view = "history";
            this.render();
          },
          showHistory,
        ),
      );
    }
    header.append(title, tabs, close);
    const controls = element("div");
    controls.className = "brief-controls";
    const team = group("Lag");
    for (const n of teams)
      team.append(
        control(
          s.own
            ? n === s.own
              ? "Ditt lag"
              : "Motståndare"
            : n === 1
              ? "Lag A"
              : "Lag B",
          () => {
            this.view = "reports";
            this.team = n;
            this.explicitTeam = true;
            this.render();
          },
          this.team === n,
        ),
      );
    const side = group("Sida att scouta");
    for (const k of ["ct", "t"])
      side.append(
        control(
          k.toUpperCase(),
          () => {
            if (s.side !== k) this.actions.side(k);
          },
          s.side === k,
        ),
      );
    const phase = group("Tid efter rundstart");
    for (const t of [10, 20, 30])
      phase.append(
        control(
          t + " s",
          () => {
            this.seconds = t;
            this.render();
          },
          this.seconds === t,
        ),
      );
    controls.append(team, side, phase);
    const table = element("div");
    table.className = "brief-grid";
    const labels = element("div");
    labels.className = "brief-line labels";
    for (const text of [
      "Spelare",
      "Efter " + this.seconds + " s",
      "Första duellen",
      "Skada inom 20 s",
    ])
      labels.append(element("span", text));
    table.append(labels);
    if (visible.some((e) => !e.report)) table.setAttribute("aria-busy", "true");
    for (const entry of visible) table.append(this.player(entry, s));
    if (!visible.length)
      table.append(element("p", "Inga spelare att visa med dina lagfilter."));
    const footer = element("div");
    footer.className = "brief-footer";
    let download: HTMLButtonElement | undefined;
    if (canFetch && this.team) {
      const selectedTeam = this.team;
      const label = teamName(selectedTeam, s.own);
      download = element("button", "Hämta demos · " + label);
      download.type = "button";
      download.className = "fetch-recordings";
      download.onclick = (event) => {
        if (event.isTrusted && d.open && download?.isConnected)
          this.actions.demos?.(selectedTeam);
      };
    }
    const note = element("p");
    footer.append(
      note,
      control("Inställningar", () => {
        d.close();
        this.actions.settings();
      }),
    );
    if (showHistory) {
      note.textContent = s.mapId
        ? "Välj Rundstart för att se demorapporter."
        : "Kartvalet uppdateras när lagen väljer.";
      if (download) {
        note.textContent = "En demo behövs för att se rundstarter.";
        note.after(download);
      }
      const form = matchForm(s, this.history, this.refreshView, this.formView);
      for (const row of Array.from(
        form.querySelectorAll<HTMLDetailsElement>(".map-form details"),
      ))
        row.open = expanded.includes(row.dataset.map);
      for (const row of Array.from(
        form.querySelectorAll<HTMLDetailsElement>(".pairs details"),
      ))
        row.open = openGroups.includes(row.dataset.group);
      d.replaceChildren(header, form, footer);
    } else if (noReports) {
      const empty = element("section");
      empty.className = "report-empty";
      empty.setAttribute("role", "status");
      const connect = visible.some((e) =>
        ["connection_required", "empty_library"].includes(
          e.report?.status || "",
        ),
      );
      const [heading, hint] = missingReports(visible, s.side, canFetch);
      empty.append(element("strong", heading), element("p", hint));
      if (download) empty.append(download);
      if (connect)
        empty.append(control("Öppna demobibliotek", this.actions.connect));
      note.textContent = "Rapporterna bygger på inspelade rundor.";
      if (connect) phase.remove();
      d.replaceChildren(header, controls, empty, footer);
    } else {
      const read =
        s.tags && this.team
          ? quickRead(
              visible,
              s.map,
              s.side,
              this.seconds,
              teamName(this.team, s.own),
              s.details ? this.actions.detail : undefined,
            )
          : undefined;
      const recent = visible.filter(
        (e) => e.report?.status === "ready" && e.report.freshness === "recent",
      ).length;
      const pending = visible.filter((e) => !e.report).length;
      note.setAttribute("role", "status");
      note.textContent = pending
        ? "Hämtar rapporter för " +
          pending +
          " av " +
          visible.length +
          " spelare…"
        : recent +
          " av " +
          visible.length +
          " har färskt underlag på " +
          s.side.toUpperCase() +
          ". Första duellen räknar båda spelarna." +
          (s.details ? " Välj en spelare för detaljer." : "");
      d.replaceChildren(
        header,
        controls,
        ...(read ? [read] : []),
        table,
        footer,
      );
    }
    if (focus)
      Array.from(d.querySelectorAll<HTMLElement>("button,summary,a"))
        .find((b) => (b.getAttribute("aria-label") || b.textContent) === focus)
        ?.focus({ preventScroll: true });
    d.scrollTop = scroll;
  }
  private player(entry: Entry, state: State) {
    const { user, report: r } = entry;
    const button = control("", () => this.actions.detail(entry));
    button.className = "brief-line person";
    button.disabled =
      !r || (!state.details && r.status !== "connection_required");
    const name = element("span");
    name.append(element("strong", user.username));
    if (r?.matches && r.status !== "single_match")
      name.append(element("small", sample(r.matches)));
    button.append(name);
    const metrics = r?.metrics ?? [];
    const status = r ? quality(r) : "";
    if (r?.status !== "ready" || r.freshness !== "recent" || r.notice)
      button.classList.add("limited");
    if (!metrics.length || !state.tags) {
      const empty = element(
        "span",
        !r
          ? "Hämtar rapport…"
          : !state.tags && metrics.length
            ? "Visa rapport"
            : r.text,
      );
      empty.className = "no-evidence";
      button.append(empty);
    } else {
      for (const [i, key] of [
        "position_" + this.seconds + "s",
        "opening_duel",
        "damage_0_20s",
      ].entries()) {
        const metric = metrics.find((m) => m.metric === key);
        const box = element("span"),
          pct = metric && share(metric);
        box.dataset.title = [
          "Efter " + this.seconds + " s",
          "Första duellen",
          "Skada ≤20 s",
        ][i];
        if (!metric || pct == null || (!i && !metric.value))
          box.append(element("small", "Saknas"));
        else {
          box.append(element("strong", i ? pct + " %" : position(metric)));
          box.append(
            element(
              "small",
              metric.numerator +
                "/" +
                metric.denominator +
                (!metric.sufficient && r?.status !== "single_match"
                  ? " · få"
                  : ""),
            ),
          );
          if (i && metric.sufficient)
            box.style.setProperty("--share", pct + "%");
        }
        button.append(box);
      }
    }
    if (status) {
      const flag = element("small", status);
      flag.className = "brief-note";
      button.append(flag);
    }
    return button;
  }
}
