export const defaults = {
  enabled: true,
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
};
export type Settings = typeof defaults;
export function normalize(value: Partial<Settings> = {}): Settings {
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    if (typeof value[key] === typeof defaults[key])
      (result as any)[key] = value[key];
  }
  const choices: Record<string, string[]> = {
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
  return result;
}
