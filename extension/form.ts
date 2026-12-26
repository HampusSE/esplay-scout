import { element } from "./dom";
import { copyButton, plain } from "./reads";
import {
  LobbyHistory,
  summarize,
  previousOpponents,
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
  if (choice.id === room.mapId) name.append(element("small", "Vald karta"));
  else if (choice.banned) name.append(element("small", "Bortvald"));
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

function vetoLines(choices: MapChoice[], teams: TeamHistory[], room: Room) {
  if (teams.length !== 2 || room.mapId || !room.pool.length) return [];
  const [ours, theirs] = room.own === 2 ? teams.slice().reverse() : teams;
  const lines: string[] = [];
  const record = (r: RecordLine) =>
    r.wins +
    "/" +
    r.played +
    (r.draws
      ? " (" + r.draws + (r.draws === 1 ? " oavgjord)" : " oavgjorda)")
      : "");
  for (const map of choices) {
    const a = ours.maps.get(map.id),
      b = theirs.maps.get(map.id);
    // Share only comparable samples. Keep the veto order and leave the decision to the caller.
    if (
      !a ||
      !b ||
      a.played < 3 ||
      b.played < 3 ||
      a.players < Math.ceil(ours.size / 2) ||
      b.players < Math.ceil(theirs.size / 2)
    )
      continue;
    lines.push(plain(map.name) + " · " + record(a) + " mot " + record(b));
  }
  if (!lines.length) return [];
  return [
    "Vunna matcher per karta · " +
      (room.own ? "vi mot motståndarna" : "lag A mot lag B"),
    ...lines,
  ];
}

export function matchForm(
  room: Room,
  history: LobbyHistory,
  render: () => void,
) {
  const section = element("section");
  section.className = "form-sheet";
  const lead = element("div");
  lead.className = "form-lead";
  const info = element("div");
  const loaded = history.results.size,
    total = room.users.length;
  const hasPool = room.pool.length > 0;
  let pool = room.pool.slice();
  if (room.mapId && !pool.some((m) => m.id === room.mapId))
    pool.unshift({
      id: room.mapId,
      name: names.get(room.mapId) || "Karta " + room.mapId,
      banned: false,
    });
  const teams = [1, 2]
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
  const caption = room.mapId
    ? "Spelarnas senaste matcher"
    : hasPool
      ? remaining.length + " av " + pool.length + " kartor kvar"
      : "Senast spelade kartor";
  info.append(element("strong", caption));
  info.append(
    element(
      "p",
      loaded
        ? "Historik för " +
            loaded +
            " av " +
            total +
            " spelare · Högst 10 matcher per person"
        : "Jämför kartor och se vilka som spelat ihop. Scout läser upp till tio offentliga resultat per spelare från Esplay.",
    ),
  );
  lead.append(info);
  if (total > loaded) {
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
  } else {
    const lines = vetoLines(remaining, teams, room);
    if (lines.length) {
      const copy = copyButton(lead, lines, "Kopiera kartor");
      copy.title =
        "Kopiera kvarvarande kartor med minst tre matcher och minst halva laget på båda sidor.";
      lead.append(copy);
    }
  }
  section.append(lead);
  if (history.message) {
    const message = element("p", history.message);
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
        "Ingen Scout-kod behövs. Resultaten finns bara i den här fliken tills du lämnar matchen.",
      ),
    );
    return section;
  }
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
  if (!pool.length) {
    section.append(
      element("p", "Inga spelade matcher med giltigt resultat hittades."),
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
  section.append(
    table,
    element(
      "p",
      "Varje match räknas en gång per lag. Inbördes möten inom dagens lag har tagits bort." +
        (room.size
          ? " Matcher med annat spelarantal har filtrerats bort."
          : "") +
        " Öppna en karta för att se resultaten.",
    ),
  );
  return section;
}
