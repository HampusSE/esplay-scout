// Steam IDs must remain strings: their integer values exceed JavaScript's safe range.
export function steamIdentity(input: string): string {
  const value = input.trim();
  const id = value.match(/^https:\/\/steamcommunity\.com\/profiles\/(\d{17})\/?$/i)?.[1] ?? value;
  if (!/^\d{17}$/.test(id)) return "";
  const account = BigInt(id) - 76561197960265728n;
  return account > 0n && account <= 4294967295n ? id : "";
}

export const defaults = {
  enabled: true,
  automatic: true,
  historyTarget: "10",
  refreshOld: true,
  historyCurrentOnly: true,
  concurrency: "1",
  opponents: true,
  teammates: true,
  tags: true,
  details: true,
  mapOnly: true,
  layout: "compact",
  size: "11",
  confidence: true,
  rounds: true,
  maxTags: "2",
  auto: true,
  compactEnhancer: true,
  placement: "auto",
  insufficient: true,
  side: "ct",
  ownTeam: "unknown",
  selfId: "", // Legacy internal ID, retained only until a Steam identity is selected.
  selfSteamId: "",
  ownTeamMatch: "",
};
export type Settings = typeof defaults;
export function normalize(value: Partial<Settings> = {}): Settings {
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    if (typeof value[key] === typeof defaults[key])
      (result as any)[key] = value[key];
  }
  const choices: Record<string, string[]> = {
    historyTarget: ["1", "3", "5", "10"],
    concurrency: ["1", "2"],
    layout: ["compact", "expanded"],
    size: ["10", "11", "12", "13"],
    maxTags: ["1", "2", "3"],
    placement: ["auto", "below", "section"],
    side: ["ct", "t"],
    ownTeam: ["unknown", "1", "2"],
  };
  for (const [key, allowed] of Object.entries(choices))
    if (!allowed.includes((result as any)[key]))
      (result as any)[key] = (defaults as any)[key];
  if (result.selfId && !/^\d{1,12}$/.test(result.selfId)) result.selfId = "";
  result.selfSteamId = steamIdentity(result.selfSteamId);
  return result;
}
