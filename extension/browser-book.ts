import type { Metric, Scout } from "./evidence";

export type Side = "ct" | "t";
export type Rounds = {
  rounds: number;
  duels: number;
  openings: number;
  damage: number;
  windows: number;
  places: Record<number, Record<string, number>>;
};
export type PlayerRecord = { name: string; ct: Rounds; t: Rounds };
export type Recording = {
  hash: string;
  map: string;
  rounds: number;
  players: Record<string, PlayerRecord>;
  at: number;
  match?: string;
  played?: string;
};
export const bookKey = "scoutRecordings";
export function empty(): Rounds {
  return {
    rounds: 0,
    duels: 0,
    openings: 0,
    damage: 0,
    windows: 0,
    places: { 10: {}, 20: {}, 30: {} },
  };
}
export async function library(): Promise<Recording[]> {
  const value = (await chrome.storage.local.get(bookKey))[bookKey];
  return Array.isArray(value) ? value : [];
}
export async function saveRecording(game: Recording) {
  return navigator.locks.request(bookKey, async () => {
    const all = await library();
    const prior = all.find(
      (g) => g.hash === game.hash || (game.match && game.match === g.match),
    );
    if (prior) {
      if (!prior.match && game.match && game.hash === prior.hash) {
        prior.match = game.match;
        prior.played = game.played;
        await chrome.storage.local.set({ [bookKey]: all });
      }
      return false;
    }
    if (all.length >= 60)
      throw Error("Biblioteket är fullt. Ta bort en tidigare match först.");
    await chrome.storage.local.set({ [bookKey]: [game, ...all] });
    return true;
  });
}
export async function forgetRecording(hash: string) {
  await navigator.locks.request(bookKey, async () => {
    const all = await library();
    await chrome.storage.local.set({
      [bookKey]: all.filter((g) => g.hash !== hash),
    });
  });
}
export function localPlayers(games: Recording[]) {
  const players = new Map<
    string,
    { id: string; name: string; maps: string[]; matches: number }
  >();
  for (const g of games)
    for (const [id, p] of Object.entries(g.players)) {
      const row = players.get(id) ?? {
        id,
        name: p.name,
        maps: [] as string[],
        matches: 0,
      };
      if (!row.maps.includes(g.map)) row.maps.push(g.map);
      row.matches++;
      players.set(id, row);
    }
  return [...players.values()];
}
function metrics(games: Recording[], id: string, side: Side) {
  const out: Metric[] = [];
  for (const metric of [
    "position_10s",
    "position_20s",
    "position_30s",
    "opening_duel",
    "damage_0_20s",
  ]) {
    const areas = new Map<string, number>();
    let numerator = 0,
      denominator = 0,
      matches = 0;
    const dates: string[] = [];
    for (const g of games) {
      const r = g.players[id][side];
      const before = denominator;
      if (metric === "opening_duel") {
        numerator += r.openings;
        denominator += r.duels;
      } else if (metric === "damage_0_20s") {
        numerator += r.damage;
        denominator += r.windows;
      } else {
        for (const [name, n] of Object.entries(
          r.places[Number(metric.slice(9, -1))],
        )) {
          areas.set(name, (areas.get(name) || 0) + n);
          denominator += n;
        }
      }
      if (denominator > before) {
        matches++;
        if (g.played) dates.push(g.played);
      }
    }
    if (!matches) continue;
    dates.sort();
    const distribution = [...areas]
      .map(([label, rounds]) => ({ label, rounds }))
      .sort((a, b) => b.rounds - a.rounds || a.label.localeCompare(b.label));
    if (distribution.length) numerator = distribution[0].rounds;
    const sufficient = matches >= 3 && denominator >= 10;
    out.push({
      metric,
      numerator,
      denominator,
      matches,
      sufficient,
      confidence: sufficient ? "måttligt underlag" : "begränsat underlag",
      date_range:
        dates.length === matches ? [dates[0], dates[dates.length - 1]] : null,
      ...(distribution.length
        ? {
            distribution,
            value: distribution[0].label,
            ties: distribution.filter((d) => d.rounds === numerator).length,
          }
        : {}),
    });
  }
  return out;
}
export function browserReport(
  games: Recording[],
  id: string,
  map: string,
  side: Side,
): Scout | undefined {
  const data = games
    .filter((g) => g.map === map && g.players[id]?.[side]?.rounds)
    .sort(
      (a, b) => (b.played || "").localeCompare(a.played || "") || b.at - a.at,
    )
    .slice(0, 10);
  if (!data.length) return;
  const stats = metrics(data, id, side);
  if (!stats.length) return;
  const position = stats.find(
    (m) => m.metric === "position_20s" && m.ties === 1,
  );
  const duel = stats.find((m) => m.metric === "opening_duel");
  const tags: string[] = [];
  if (position) tags.push(position.value + " vid 20 s");
  if (duel)
    tags.push("Första duellen " + duel.numerator + "/" + duel.denominator);
  const date = data[0].played;
  const freshness = data.some((g) => !g.played)
    ? "unknown"
    : Date.now() - Date.parse(date!) > 30 * 86400000
      ? "stale"
      : "recent";
  return {
    text: tags.join(" · ") || "Visa uppmätta rundor",
    tags,
    metrics: stats,
    matches: data.length,
    status: data.length === 1 ? "single_match" : "ready",
    freshness,
    latest_match: {
      played_at: date,
      metrics: metrics([data[0]], id, side),
      limitations: ["Området är det senast registrerade i demofilen."],
    },
  };
}
