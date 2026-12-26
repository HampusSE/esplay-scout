import type { User } from "./identity";

export type MapChoice = { id: number; name: string; banned: boolean };
export type Game = {
  id: string;
  map: number;
  team: number;
  a: number;
  b: number;
  stats?: { kills: number; deaths: number; assists: number };
};
type Registry = Record<string, { name: string; esplay_id: number }>;

export function mapId(value: unknown) {
  if (typeof value === "string" && /^\d{1,6}$/.test(value))
    value = Number(value);
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

function mapList(value: unknown) {
  if (!Array.isArray(value)) return [];
  const ids = new Set<number>();
  for (const item of value.slice(0, 64)) {
    const id = mapId(item?.map_id ?? item?.id ?? item);
    if (id) ids.add(id);
  }
  return [...ids];
}

export function vetoMaps(
  pool: unknown,
  bans: unknown,
  registry: Registry,
): MapChoice[] {
  const removed = new Set(mapList(bans));
  const names = new Map(
    Object.values(registry).map((m) => [m.esplay_id, m.name]),
  );
  return mapList(pool).map((id) => ({
    id,
    name: names.get(id) ?? "Karta " + id,
    banned: removed.has(id),
  }));
}

function games(input: unknown, current: string, size?: number): Game[] {
  if (!Array.isArray(input)) throw Error("Historiken saknas");
  const valid = new Map<string, Game>();
  const disputed = new Set<string>();
  for (const row of input.slice(0, 10)) {
    if (
      !row ||
      (size && row.size != null && row.size !== size) ||
      row.completed === false ||
      row.completed === null ||
      row.completed === 0
    )
      continue;
    const { team, id, score_1: a, score_2: b } = row;
    const map = mapId(row.map_id);
    if (
      typeof id !== "string" ||
      !/^[\w-]{1,64}$/.test(id) ||
      id === current ||
      !map ||
      (team !== 1 && team !== 2) ||
      ![a, b].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 200) ||
      a + b === 0
    )
      continue;
    if (disputed.has(id)) continue;
    const previous = valid.get(id);
    const { kills, deaths, assists } = row;
    const stats = [kills, deaths, assists].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 250,
    )
      ? { kills, deaths, assists }
      : undefined;
    const game = { id, map, team, a, b, stats };
    if (previous && (previous.team !== team || !sameResult(previous, game))) {
      disputed.add(id);
      valid.delete(id);
    } else valid.set(id, game);
  }
  return [...valid.values()];
}

function sameResult(a: Game, b: Game) {
  return a.map === b.map && a.a === b.a && a.b === b.b;
}

export function previousOpponents(
  self: number | undefined,
  users: User[],
  history: Map<number, Game[]>,
) {
  const me = users.find((u) => u.id === self);
  if (!me) return [];
  const meetings = [];
  for (const game of history.get(me.id) ?? []) {
    const names = users
      .filter(
        (u) =>
          u.team !== me.team &&
          history
            .get(u.id)
            ?.some(
              (other) =>
                other.id === game.id &&
                other.team !== game.team &&
                sameResult(game, other),
            ),
      )
      .map((u) => u.username);
    if (!names.length) continue;
    const [a, b] = game.team === 1 ? [game.a, game.b] : [game.b, game.a];
    meetings.push({ id: game.id, map: game.map, names, score: a + "–" + b });
  }
  return meetings;
}

type Pair = { names: [string, string]; ids: string[] };
export type RecordLine = {
  played: number;
  wins: number;
  draws: number;
  players: number;
  matches: { id: string; score: string; players: string[] }[];
};
export type TeamHistory = {
  maps: Map<number, RecordLine>;
  pairs: Pair[];
  available: number;
  size: number;
  team: number;
};

export function summarize(
  users: User[],
  history: Map<number, Game[]>,
  team: number,
): TeamHistory {
  const members = users.filter((u) => u.team === team);
  // One old lobby is one result even if the entire roster appears in it.
  const groups = new Map<
    string,
    { game: Game; members: User[]; mixed: boolean; invalid: boolean }
  >();
  for (const member of members) {
    for (const game of history.get(member.id) ?? []) {
      const group = groups.get(game.id) ?? {
        game,
        members: [],
        mixed: false,
        invalid: false,
      };
      const first = group.game;
      if (!sameResult(first, game)) group.invalid = true;
      if (first.team !== game.team) group.mixed = true;
      group.members.push(member);
      groups.set(game.id, group);
    }
  }
  const pairs = new Map<string, Pair>();
  const maps = new Map<number, RecordLine>();
  const coverage = new Map<number, Set<number>>();
  for (const group of groups.values()) {
    const { game } = group;
    if (group.invalid) continue;
    for (const [index, u] of group.members.entries()) {
      for (const v of group.members.slice(index + 1)) {
        const side = (id: number) =>
          history.get(id)?.find((g) => g.id === game.id)?.team;
        if (side(u.id) !== side(v.id)) continue;
        const key = u.id + "/" + v.id;
        const pair = pairs.get(key) ?? {
          names: [u.username, v.username] as [string, string],
          ids: [] as string[],
        };
        pair.ids.push(game.id);
        pairs.set(key, pair);
      }
    }
    // A previous head-to-head inside today's team has no common result.
    if (group.mixed) continue;
    const line: RecordLine = maps.get(game.map) ?? {
      played: 0,
      wins: 0,
      draws: 0,
      players: 0,
      matches: [],
    };
    const [a, b] = game.team === 1 ? [game.a, game.b] : [game.b, game.a];
    line.played++;
    if (a > b) line.wins++;
    if (a === b) line.draws++;
    line.matches.push({
      id: game.id,
      score: a + "–" + b,
      players: group.members.map((u) => u.username),
    });
    const people = coverage.get(game.map) ?? new Set<number>();
    for (const u of group.members) people.add(u.id);
    coverage.set(game.map, people);
    line.players = people.size;
    maps.set(game.map, line);
  }
  return {
    maps,
    team,
    size: members.length,
    available: members.filter((u) => history.has(u.id)).length,
    pairs: [...pairs.values()]
      .filter((p) => p.ids.length >= 2)
      .sort((a, b) => b.ids.length - a.ids.length),
  };
}

// Only the open lobby owns this cache. A map lock reuses it, a roster change clears it.
export class LobbyHistory {
  readonly results = new Map<number, Game[]>();
  private controller?: AbortController;
  private signature = "";
  private blockedUntil = 0;
  private cooldown = 0;
  message = "";
  attempted = false;
  get busy() {
    return !!this.controller;
  }
  get limited() {
    return Date.now() < this.blockedUntil;
  }
  sync(match: string, users: User[], size?: number) {
    const key = JSON.stringify([
      match,
      size,
      users.map((u) => [u.id, u.team]).sort(),
    ]);
    if (key === this.signature) return;
    this.reset();
    this.signature = key;
  }
  reset() {
    this.controller?.abort();
    this.controller = undefined;
    this.signature = "";
    this.attempted = false;
    this.results.clear();
    this.message = "";
    this.cooldown = 0;
  }
  async load(match: string, users: User[], render: () => void, size?: number) {
    if (this.busy || !users.length) return;
    if (this.limited || Date.now() < this.cooldown) {
      this.message =
        "Försök igen om " +
        Math.ceil(
          (Math.max(this.blockedUntil, this.cooldown) - Date.now()) / 1000,
        ) +
        " s.";
      render();
      return;
    }
    const ids = users.map((u) => u.id).filter((id) => !this.results.has(id));
    if (!ids.length) return;
    const controller = new AbortController();
    this.attempted = true;
    this.controller = controller;
    this.message = "";
    render();
    const run = async () => {
      while (ids.length && !controller.signal.aborted && !this.limited) {
        const id = ids.shift()!;
        const query = new URLSearchParams({
          id: String(id),
          limit: "10",
          max_timestamp: "0",
          flags: "0",
          map_id: "null",
          size: "0",
        });
        try {
          const response = await fetch("/api/profile/matches/list?" + query, {
            credentials: "omit",
            redirect: "error",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(6000),
            ]),
          });
          if (controller.signal.aborted) return;
          if ([401, 403, 429].includes(response.status)) {
            const retry = response.headers.get("Retry-After") || "";
            const ms = /^\d+$/.test(retry)
              ? Number(retry) * 1000
              : Date.parse(retry) - Date.now();
            this.blockedUntil =
              Date.now() + Math.max(60000, Number.isFinite(ms) ? ms : 0);
            this.message =
              response.status === 429
                ? "Esplay har begränsat antalet anrop."
                : "Esplay tillåter inte offentlig historik just nu.";
            return;
          }
          if (!response.ok) continue;
          const rows = games(await response.json(), match, size);
          if (controller.signal.aborted) return;
          this.results.set(id, rows);
        } catch {
          if (controller.signal.aborted) return;
        }
      }
    };
    await Promise.all([run(), run()]);
    if (this.controller !== controller) return;
    this.controller = undefined;
    this.cooldown = Date.now() + 5000;
    if (!this.message && this.results.size < users.length)
      this.message = "Alla spelares historik gick inte att läsa.";
    render();
  }
}
