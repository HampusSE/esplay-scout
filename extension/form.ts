import { element } from "./dom";
import { copyButton, plain } from "./reads";
import {
  LobbyHistory,
  summarize,
  previousOpponents,
  type Game,
  type RecordLine,
  type TeamHistory,
  type MapChoice,
} from "./history";
import type { User } from "./identity";
import registry from "../cloud/maps.json";

export type Room = {
  match: string;
  size?: number;
  self?: number;
  pool: MapChoice[];
  mapId?: number;
  users: User[];
  own?: number;
};
const names = new Map(
  Object.values(registry).map((m) => [m.esplay_id, m.name]),
);
export function teamName(team: number, own?: number) {
  return own
    ? team === own
      ? "Ditt lag"
      : "Motståndare"
    : team === 1
      ? "Lag A"
      : "Lag B";
}
function score(record: RecordLine | undefined, size: number) {
  const box = element("span");
  box.className = "record";
  if (!record) {
    box.append(element("small", "Inga resultat"));
    return box;
  }
  const numbers = element("span");
  numbers.append(
    element("strong", record.wins + "/" + record.played),
    document.createTextNode(" vunna"),
  );
  if (record.played >= 3) {
    const rate = element(
      "span",
      Math.round((100 * record.wins) / record.played) + " %",
    );
    rate.className = "win-rate";
    numbers.append(rate);
  }
  const bar = element("i");
  bar.style.setProperty("--wins", (100 * record.wins) / record.played + "%");
  if (record.played < 3) box.classList.add("thin");
  box.append(
    numbers,
    ...(record.played >= 3 ? [bar] : []),
    element(
      "small",
      record.players +
        "/" +
        size +
        " spelare" +
        (record.played < 3 ? " · få matcher" : "") +
        (record.draws
          ? " · " +
            record.draws +
            (record.draws === 1 ? " oavgjord" : " oavgjorda")
          : ""),
    ),
  );
  return box;
}

function matchLink(id: string, title: string) {
  const link = element("a", title + " ↗");
  link.href = "/m/" + encodeURIComponent(id);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}
function playerResults(
  room: Room,
  teams: TeamHistory[],
  history: LobbyHistory,
) {
  const block = element("details");
  block.className = "form-players";
  const head = element("summary");
  head.append(
    element("strong", "Spelarnas form"),
    element("span", "Senaste matchen först"),
  );
  block.append(head);
  const grid = element("div");
  for (const team of teams) {
    const column = element("section");
    column.append(element("h3", teamName(team.team, room.own)));
    for (const user of room.users.filter((u) => u.team === team.team)) {
      const row = element("div");
      const games = history.results.get(user.id);
      row.dataset.player = String(user.id);
      row.append(element("strong", user.username));
      if (!games?.length) {
        row.append(element("small", games ? "Inga resultat" : "Saknas"));
      } else {
        const links = element("span");
        for (const game of games) links.append(resultLink(user, game));
        row.append(links);
      }
      column.append(row);
    }
    grid.append(column);
  }
  block.append(
    grid,
    element(
      "p",
      "V = vinst, F = förlust, O = oavgjort. Välj ett resultat för att öppna matchen.",
    ),
  );
  return block;
}

function resultLink(user: User, game: Game) {
  const [ours, theirs] = game.team === 1 ? [game.a, game.b] : [game.b, game.a];
  const result = ours === theirs ? "O" : ours > theirs ? "V" : "F";
  const link = matchLink(game.id, "");
  link.textContent = result;
  link.dataset.result = result;
  const stats = game.stats;
  const numbers = stats
    ? " · " + [stats.kills, stats.deaths, stats.assists].join("/") + " K/D/A"
    : "";
  link.title =
    [
      user.username,
      names.get(game.map) ?? "Karta " + game.map,
      ours + "–" + theirs,
    ].join(" · ") + numbers;
  link.setAttribute("aria-label", link.title);
  return link;
}

export type MapFilter = "all" | "remaining" | "comparable";
export type FormView = { filter: MapFilter; playersOpen: boolean };

function mapRow(
  choice: MapChoice,
  teams: TeamHistory[],
  room: Room,
  history: LobbyHistory,
) {
  const row = element("details");
  row.dataset.map = String(choice.id);
  if (choice.banned) row.className = "banned";
  const head = element("summary");
  const name = element("span");
  name.append(element("strong", choice.name));
  if (choice.id === room.mapId) {
    row.className = "selected-map";
    name.append(element("small", "Vald karta"));
  } else if (choice.banned) name.append(element("small", "Bortvald"));
  head.append(name);
  for (const team of teams)
    head.append(score(team.maps.get(choice.id), team.size));
  row.append(head);
  const links = element("div");
  links.className = "form-links";
  for (const team of teams) {
    const column = element("div");
    column.append(element("strong", teamName(team.team, room.own)));
    const matches = team.maps.get(choice.id)?.matches;
    if (!matches?.length)
      column.append(element("small", "Inga resultat på kartan"));
    const ids = new Set(matches?.map((g) => g.id));
    const form = element("div");
    form.className = "individual";
    for (const user of room.users.filter((u) => u.team === team.team)) {
      const sample = (history.results.get(user.id) || []).filter(
        (g) => ids.has(g.id) && g.stats,
      );
      if (!sample.length) continue;
      const total = (key: "kills" | "deaths" | "assists") =>
        sample.reduce((s, g) => s + g.stats![key], 0);
      const row = element("div");
      row.append(
        element("span", user.username),
        element("span", String(sample.length)),
        element(
          "strong",
          [total("kills"), total("deaths"), total("assists")].join(" / "),
        ),
      );
      form.append(row);
    }
    if (form.childElementCount) {
      const label = element("div");
      label.append(
        element("small", "Spelare"),
        element("small", "Matcher"),
        element("small", "K / D / A"),
      );
      form.prepend(label);
      column.append(form);
    }
    for (const game of matches ?? [])
      column.append(
        matchLink(game.id, game.score + "  " + game.players.join(", ")),
      );
    links.append(column);
  }
  row.append(links);
  return row;
}

type Comparison = {
  map: MapChoice;
  left: RecordLine;
  right: RecordLine;
  gap: number;
};

// Keep one eligibility rule for the visible comparison and the text shared with the team.
function comparisons(pool: MapChoice[], teams: TeamHistory[]) {
  const rows: Comparison[] = [];
  for (const map of pool) {
    const left = teams[0].maps.get(map.id);
    const right = teams[1].maps.get(map.id);
    if (
      !left ||
      !right ||
      left.played < 3 ||
      right.played < 3 ||
      left.players * 2 < teams[0].size ||
      right.players * 2 < teams[1].size
    )
      continue;
    const gap =
      Math.abs(left.wins * right.played - right.wins * left.played) /
      (left.played * right.played);
    rows.push({ map, left, right, gap });
  }
  return rows;
}

function record(r: RecordLine) {
  return (
    r.wins +
    "/" +
    r.played +
    (r.draws
      ? " (" + r.draws + (r.draws === 1 ? " oavgjord)" : " oavgjorda)")
      : "")
  );
}

function vetoFocus(
  section: HTMLElement,
  rows: Comparison[],
  teams: TeamHistory[],
  own?: number,
) {
  // On equal gaps prefer the larger minimum sample, then the original veto order.
  const top = rows
    .slice()
    .sort(
      (a, b) =>
        b.gap - a.gap ||
        Math.min(b.left.played, b.right.played) -
          Math.min(a.left.played, a.right.played),
    )[0];
  if (!top || Math.round(top.gap * 100) === 0) return;
  const jump = element("button");
  jump.type = "button";
  jump.className = "veto-focus";
  const note = element("span");
  note.append(
    element(
      "small",
      rows.length > 1 ? "Störst skillnad i vinstandel" : "Jämförbar karta",
    ),
    element("strong", top.map.name),
  );
  jump.append(note);
  for (const [i, r] of [top.left, top.right].entries()) {
    const side = element("span");
    side.append(
      element("small", teamName(teams[i].team, own)),
      element("strong", record(r)),
    );
    jump.append(side);
  }
  const ahead =
    top.left.wins / top.left.played > top.right.wins / top.right.played ? 0 : 1;
  const gap = element("span");
  gap.append(
    element(
      "small",
      teamName(teams[ahead].team, own) +
        " +" +
        Math.round(top.gap * 100) +
        " pp",
    ),
    document.createTextNode("Visa matcher ↓"),
  );
  gap.title = "Skillnad i procentenheter";
  jump.append(gap);
  jump.title = "Minst tre matcher och minst halva laget på båda sidor.";
  jump.onclick = () => {
    const target = section.querySelector<HTMLDetailsElement>(
      '.map-form details[data-map="' + top.map.id + '"]',
    );
    if (!target) return;
    target.open = true;
    target.querySelector("summary")?.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  };
  return jump;
}

export function matchForm(
  room: Room,
  history: LobbyHistory,
  render: () => void,
  view: FormView,
) {
  const section = element("section");
  section.className = "form-sheet";
  const lead = element("div");
  lead.className = "form-lead";
  const info = element("div");
  const loaded = history.results.size,
    total = room.users.length;
  const hasPool = room.pool.length > 0;
  const pool = room.pool.slice();
  if (room.mapId && !pool.some((m) => m.id === room.mapId))
    pool.unshift({
      id: room.mapId,
      name: names.get(room.mapId) || "Karta " + room.mapId,
      banned: false,
    });
  const teams = (room.own === 2 ? [2, 1] : [1, 2])
    .filter((team) => room.users.some((u) => u.team === team))
    .map((t) => summarize(room.users, history.results, t));
  if (!hasPool) {
    const recent = new Set(teams.flatMap((t) => [...t.maps.keys()]));
    for (const id of recent)
      if (id !== room.mapId)
        pool.push({ id, name: names.get(id) || "Karta " + id, banned: false });
  }
  pool.sort(
    (a, b) =>
      Number(b.id === room.mapId) - Number(a.id === room.mapId) ||
      Number(a.banned) - Number(b.banned),
  );
  const remaining = pool.filter((m) => !m.banned);
  const canCompare =
    hasPool && !room.mapId && loaded === total && teams.length === 2;
  const rows = canCompare ? comparisons(remaining, teams) : [];
  const caption = room.mapId
    ? "Spelarnas senaste matcher"
    : hasPool
      ? remaining.length + " av " + pool.length + " kartor kvar"
      : "Senast spelade kartor";
  info.append(element("strong", caption));
  const status = element(
    "p",
    history.busy
      ? "Hämtar offentliga resultat från Esplay…"
      : loaded
        ? "Historik för " +
          loaded +
          " av " +
          total +
          " spelare · Högst 10 matcher per person"
        : "Jämför lagens resultat och se vilka som spelat ihop. Upp till tio matcher per spelare.",
  );
  status.setAttribute("role", "status");
  info.append(status);
  lead.append(info);
  if (total === 0) {
    status.textContent =
      "Inga spelare visas. Kontrollera dina lagfilter i Inställningar.";
  } else if (total > loaded) {
    const load = element(
      "button",
      history.busy
        ? "Hämtar…"
        : history.attempted
          ? "Försök igen"
          : "Hämta matchhistorik",
    );
    load.type = "button";
    load.className = "button button-primary";
    load.disabled = history.busy;
    load.onclick = (event) => {
      if (event.isTrusted)
        void history.load(room.match, room.users, render, room.size);
    };
    lead.append(load);
  } else if (rows.length) {
    const lines = [
      "Vunna matcher per karta · " +
        (room.own ? "vi mot motståndarna" : "lag A mot lag B"),
      ...rows.map(
        ({ map, left, right }) =>
          plain(map.name) + " · " + record(left) + " mot " + record(right),
      ),
    ];
    const copy = copyButton(lead, lines, "Kopiera kartor");
    copy.title =
      "Kopiera kvarvarande kartor med minst tre matcher och minst halva laget på båda sidor.";
    lead.append(copy);
  }
  section.append(lead);
  if (history.busy) section.setAttribute("aria-busy", "true");
  if (history.message) {
    const message = element("p", history.message);
    message.className = "form-status";
    message.setAttribute("role", "status");
    section.append(message);
  }
  if (!loaded) {
    if (pool.length) {
      const list = element("div");
      list.className = "pool";
      for (const choice of pool) {
        const chip = element("span", choice.name);
        if (choice.banned) {
          chip.className = "banned";
          chip.append(element("small", "Bortvald"));
        }
        if (choice.id === room.mapId)
          chip.append(element("small", "Vald karta"));
        list.append(chip);
      }
      section.append(list);
    }
    section.append(
      element(
        "p",
        "Historiken hämtas från Esplay och försvinner när du lämnar matchen.",
      ),
    );
    return section;
  }
  const focus = vetoFocus(section, rows, teams, room.own);
  if (focus) section.append(focus);
  const pairs = element("div");
  pairs.className = "pairs";
  const meetings = previousOpponents(room.self, room.users, history.results);
  if (meetings.length) {
    const block = element("details");
    block.dataset.group = "opponents";
    const head = element("summary");
    const players = [...new Set(meetings.flatMap((m) => m.names))];
    head.append(
      element("small", "Du har mött"),
      element(
        "strong",
        players.slice(0, 2).join(", ") +
          (players.length > 2 ? " +" + (players.length - 2) : ""),
      ),
      element(
        "span",
        meetings.length === 1
          ? "1 tidigare match"
          : meetings.length + " tidigare matcher",
      ),
    );
    block.append(head);
    for (const m of meetings) {
      const line = element("div");
      line.append(
        element("small", "Mot " + m.names.join(", ")),
        matchLink(
          m.id,
          (names.get(m.map) ?? "Karta " + m.map) + " · " + m.score,
        ),
      );
      block.append(line);
    }
    pairs.append(block);
  }
  for (const team of teams) {
    const pair = team.pairs[0];
    if (!pair) continue;
    const block = element("details");
    block.dataset.group = String(team.team);
    const head = element("summary");
    head.append(
      element("small", teamName(team.team, room.own) + " · Har spelat ihop"),
      element("strong", pair.names.join(" + ")),
      element("span", pair.ids.length + " matcher ihop"),
    );
    block.append(head);
    for (const duo of team.pairs.slice(0, 4)) {
      const line = element("div");
      line.append(element("small", duo.names.join(" + ")));
      duo.ids.forEach((id, i) => {
        const link = matchLink(id, String(i + 1));
        link.setAttribute(
          "aria-label",
          duo.names.join(" och ") + ", match " + (i + 1),
        );
        line.append(link);
      });
      block.append(line);
    }
    pairs.append(block);
  }
  if (pairs.childElementCount) section.append(pairs);
  if (teams.length && history.results.size) {
    const players = playerResults(room, teams, history);
    players.open = view.playersOpen;
    players.ontoggle = () => {
      if (players.isConnected) view.playersOpen = players.open;
    };
    section.append(players);
  }
  if (!pool.some((choice) => teams.some((t) => t.maps.has(choice.id)))) {
    section.append(
      element(
        "p",
        hasPool
          ? "Ingen av kartorna finns bland spelarnas senaste giltiga resultat."
          : "Inga spelade matcher med giltigt resultat hittades.",
      ),
    );
    return section;
  }
  const table = element("div");
  table.className = "map-form";
  table.style.setProperty("--teams", String(teams.length || 1));
  const header = element("div");
  header.className = "form-head";
  header.append(element("span", hasPool ? "Karta" : "Historik"));
  for (const t of teams)
    header.append(
      element(
        "span",
        teamName(t.team, room.own) + " · " + t.available + "/" + t.size,
      ),
    );
  table.append(header);
  for (const choice of pool) table.append(mapRow(choice, teams, room, history));
  if (hasPool && !room.mapId && pool.length > 1) {
    const filters = element("div");
    filters.className = "choices map-filters";
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "Visa kartor");
    const comparable = new Set(rows.map((r) => String(r.map.id)));
    const options: [MapFilter, string, number][] = [
      ["all", "Alla", pool.length],
    ];
    if (remaining.length && remaining.length < pool.length)
      options.push(["remaining", "Kvar", remaining.length]);
    if (comparable.size && comparable.size < remaining.length)
      options.push(["comparable", "Jämförbara", comparable.size]);
    const show = (filter: MapFilter) => {
      view.filter = filter;
      for (const b of Array.from(filters.querySelectorAll("button")))
        b.setAttribute("aria-pressed", String(b.dataset.filter === filter));
      for (const detail of Array.from(table.querySelectorAll("details")))
        detail.hidden =
          filter === "remaining"
            ? detail.classList.contains("banned")
            : filter === "comparable" && !comparable.has(detail.dataset.map!);
    };
    for (const [key, label, count] of options) {
      const b = element("button", label + " · " + count);
      b.type = "button";
      b.dataset.filter = key;
      b.onclick = () => show(key);
      filters.append(b);
    }
    show(options.some(([key]) => key === view.filter) ? view.filter : "all");
    if (options.length > 1) section.append(filters);
    if (canCompare && !rows.length && remaining.length > 1)
      section.append(
        element(
          "p",
          "Ingen kvarvarande karta har tillräckligt med resultat för båda lagen ännu.",
        ),
      );
  }
  section.append(
    table,
    element(
      "p",
      "Varje match räknas en gång per lag. Öppna en karta för att se spelarnas resultat." +
        (canCompare
          ? " För jämförelse krävs minst tre matcher och minst halva laget på vardera sidan."
          : ""),
    ),
  );
  return section;
}
