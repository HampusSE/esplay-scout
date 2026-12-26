import { CLOUD_ORIGIN } from "./cloud-service";
type Connection = { service_url: string; token: string };
type Queued = {
  id: string;
  generation: number;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};
let connection: Connection | undefined;
let generation = 0;
const cache = new Map<string, { at: number; value: any }>();
const queues = new Map<string, Queued[]>();
const flights = new Map<string, Promise<unknown>>();
export function clearCloudCache() {
  generation++;
  cache.clear();
  flights.clear();
  for (const rows of queues.values())
    for (const row of rows) row.reject(Error("Anslutningen har ändrats"));
  queues.clear();
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.scoutCloudConnection) {
    connection = undefined;
    clearCloudCache();
  }
});
export async function cloudConnection() {
  if (!connection) {
    const requested = generation;
    const saved = await chrome.storage.local.get("scoutCloudConnection");
    if (requested !== generation) return undefined;
    const c = saved.scoutCloudConnection;
    if (
      !CLOUD_ORIGIN ||
      c?.scope !== "read" ||
      c?.service_url !== CLOUD_ORIGIN ||
      !/^[A-Za-z0-9_-]{24,100}$/.test(c?.token || "")
    )
      return undefined;
    connection = c;
  }
  return connection;
}
async function remote(path: string) {
  const c = await cloudConnection();
  if (!c) throw Error("Ingen delad tjänst är ansluten");
  const response = await fetch(c.service_url + path, {
    headers: { Authorization: "Bearer " + c.token },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok)
    throw Error(
      response.status === 401
        ? "Pilotåtkomsten behöver förnyas"
        : "Den delade tjänsten kunde inte nås",
    );
  return response.json();
}
export async function cloudRead(message: any): Promise<unknown> {
  if (message.type === "maps") return remote("/v1/maps");
  if (message.type === "playerList")
    return remote(
      "/v1/players" +
        (message.cursor ? "?cursor=" + encodeURIComponent(message.cursor) : ""),
    );
  if (message.type === "identities") {
    const rows = [];
    for (let i = 0; i < message.ids.length; i += 10) {
      const result = await remote(
        "/v1/identities?" +
          new URLSearchParams({ ids: message.ids.slice(i, i + 10).join(",") }),
      );
      rows.push(...result.identities);
    }
    return {
      identities: Object.fromEntries(
        rows.map((row: any) => [row.esplay_id, row.steam_id]),
      ),
    };
  }
  if (message.type !== "scout")
    throw Error("Åtgärden kräver den lokala analystjänsten");
  const group = (message.map || "") + "|" + message.side;
  const key = group + "|" + message.player_id;
  const old = cache.get(key);
  if (
    old &&
    Date.now() - old.at <
      (["missing", "pending", "waiting"].includes(old.value.status)
        ? 5000
        : 30000)
  )
    return old.value;
  if (flights.has(key)) return flights.get(key)!;
  const flight = new Promise((resolve, reject) => {
    const pending = queues.get(group) || [];
    pending.push({ id: message.player_id, generation, resolve, reject });
    if (queues.has(group)) return;
    queues.set(group, pending);
    setTimeout(() => {
      if (queues.get(group) !== pending) return;
      queues.delete(group);
      void (async () => {
        const ids = [...new Set(pending.map((row) => row.id))];
        for (let offset = 0; offset < ids.length; offset += 10) {
          const chunk = ids.slice(offset, offset + 10),
            waiting = pending.filter((row) => chunk.includes(row.id));
          try {
            if (waiting.some((row) => row.generation !== generation))
              throw Error("Anslutningen har ändrats");
            const query = new URLSearchParams({
              ids: chunk.join(","),
              side: message.side,
            });
            if (message.map) query.set("map", message.map);
            const result = await remote("/v1/scouting?" + query);
            for (const row of waiting) {
              if (row.generation !== generation) {
                row.reject(Error("Anslutningen har ändrats"));
                continue;
              }
              const value = result.profiles?.[row.id];
              if (
                !value ||
                typeof value.status !== "string" ||
                typeof value.text !== "string"
              )
                throw Error("Ogiltigt scoutingsvar");
              if (cache.size >= 500) cache.delete(cache.keys().next().value!);
              cache.set(group + "|" + row.id, { at: Date.now(), value });
              row.resolve(value);
            }
          } catch (error) {
            for (const row of waiting)
              row.reject(
                error instanceof Error ? error : Error("Scouting saknas"),
              );
          }
        }
      })();
    }, 25);
  });
  flights.set(key, flight);
  return flight.finally(() => {
    if (flights.get(key) === flight) flights.delete(key);
  });
}
