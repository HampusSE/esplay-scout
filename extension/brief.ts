import { element } from "./dom";
import { position, sample, share, quality, type Scout } from "./evidence";
import type { User } from "./identity";

export type Entry = { user: User; report?: Scout };
type State = {
  map: string;
  side: string;
  own?: number;
  entries: Entry[];
  details: boolean;
  tags: boolean;
};
type Actions = {
  side: (side: string) => void;
  detail: (entry: Entry) => void;
  settings: () => void;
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

export class MatchBrief {
  private state?: State;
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
      players: entries.length,
      loading: entries.some((e) => !e.report),
      needsConnection: entries.some(
        (e) => e.report?.status === "connection_required",
      ),
      offline: entries.some((e) => e.report?.status === "offline"),
      reports: entries.filter((e) => e.report?.metrics?.length).length,
    };
  }
  clear() {
    this.state = undefined;
    this.team = undefined;
    this.dialog?.close();
    this.dialog?.remove();
    this.dialog = undefined;
  }
  update(state: State) {
    if (!this.state) this.team = undefined;
    this.state = state;
    if (this.dialog?.open) this.render();
  }
  open(root: ShadowRoot, team?: number) {
    if (!this.state) return false;
    if (team) this.team = team;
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
    const signature = JSON.stringify([
      teams,
      s.map,
      s.side,
      s.own,
      s.tags,
      s.details,
      this.team,
      this.seconds,
      visible,
    ]);
    if (this.signature === signature) return;
    this.signature = signature;
    const active = (d.getRootNode() as ShadowRoot).activeElement;
    const focus =
      active && d.contains(active)
        ? active.getAttribute("aria-label") || active.textContent
        : null;
    const scroll = d.scrollTop;
    const header = element("div");
    header.className = "header";
    const title = element("div");
    title.append(
      element("small", "SCOUT   /   MATCHÖVERSIKT"),
      element("h2", s.map),
    );
    const close = control("×", () => d.close());
    close.className = "close";
    close.setAttribute("aria-label", "Stäng matchöversikt");
    header.append(title, close);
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
            this.team = n;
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
      "Första duell",
      "Skada inom 20 s",
    ])
      labels.append(element("span", text));
    table.append(labels);
    for (const entry of visible) table.append(this.player(entry, s));
    if (!visible.length)
      table.append(element("p", "Inga spelare att visa med dina lagfilter."));
    const footer = element("div");
    footer.className = "brief-footer";
    const note = element(
      "p",
      "Andelar av uppmätta rundor på " +
        s.side.toUpperCase() +
        ". Första duellen räknar båda spelarna.",
    );
    footer.append(
      note,
      control("Inställningar", () => {
        d.close();
        this.actions.settings();
      }),
    );
    d.replaceChildren(header, controls, table, footer);
    if (focus)
      Array.from(d.querySelectorAll("button"))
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
    if (r?.matches) name.append(element("small", sample(r.matches)));
    button.append(name);
    const metrics = r?.metrics ?? [];
    const status = r ? quality(r) : "";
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
          "Första duell",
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
          if (i) box.style.setProperty("--share", pct + "%");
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
