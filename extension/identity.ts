import type { MapChoice } from "./history";
import { steamIdentity, type Settings } from "./settings";
export type User = { id: number; username: string; team?: number };
export type Meta = {
  size?: number;
  map_id?: number;
  pool?: MapChoice[];
  users: User[];
};

export function steam64(account: unknown): string {
  if (
    !Number.isInteger(account) ||
    Number(account) <= 0 ||
    Number(account) > 0xffffffff
  )
    throw Error("Profilen saknar ett giltigt Steam-ID");
  return (76561197960265728n + BigInt(Number(account))).toString();
}

type CachedIdentity = { steam: string; at: number };
const identityKey = "scoutVerifiedIdentities";
const identityLifetime = 24 * 60 * 60 * 1000;

// Resolve numeric lobby IDs using Esplay's own profile response. No demo, local
// parser or shared-database identity row is needed to read scouting by SteamID64.
export class LobbyIdentities {
  private records = new Map<string, CachedIdentity>();
  private attempts = new Map<string, number>();
  private loading = new Set<string>();
  private controller?: AbortController;
  private pending?: Promise<void>;
  private loaded = false;
  private blockedUntil = 0;
  constructor(
    private links: Record<string, string>,
    private changed: () => void,
  ) {}

  searching(id: number) {
    return this.loading.has(String(id));
  }

  refresh(users: User[]): Promise<void> {
    if (this.pending) return this.pending;
    const controller = new AbortController();
    this.controller = controller;
    this.pending = this.run(users, controller.signal).finally(() => {
      if (this.controller === controller) this.controller = undefined;
      this.pending = undefined;
    });
    return this.pending;
  }
  private async run(users: User[], signal: AbortSignal) {
    if (!this.loaded) {
      this.loaded = true;
      try {
        const saved = (await chrome.storage?.local.get(identityKey))?.[
          identityKey
        ];
        if (saved && typeof saved === "object" && !Array.isArray(saved)) {
          for (const [id, raw] of Object.entries(saved).slice(0, 200)) {
            const row = raw as CachedIdentity;
            if (
              !/^\d{1,12}$/.test(id) ||
              !row ||
              typeof row.steam !== "string" ||
              !steamIdentity(row.steam) ||
              !Number.isFinite(row.at) ||
              row.at > Date.now() ||
              Date.now() - row.at >= identityLifetime
            )
              continue;
            this.records.set(id, { steam: row.steam, at: row.at });
          }
        }
      } catch {
        /* Cache is optional. An unavailable browser store cannot block lookup. */
      }
    }
    if (signal.aborted) return;
    const ids = [
      ...new Set(
        users
          .filter((user) => Number.isSafeInteger(user.id) && user.id > 0)
          .slice(0, 20)
          .map((user) => String(user.id)),
      ),
    ];
    const todo: string[] = [];
    let restored = false;
    let updated = false;
    for (const id of ids) {
      const old = this.records.get(id);
      if (old && Date.now() - old.at < identityLifetime) {
        if (this.links[id] !== old.steam) {
          this.links[id] = old.steam;
          restored = true;
        }
      } else {
        if (old) updated = true;
        this.records.delete(id);
        delete this.links[id];
        if (
          Date.now() >= this.blockedUntil &&
          Date.now() >= (this.attempts.get(id) || 0)
        ) {
          todo.push(id);
          this.loading.add(id);
        }
      }
    }
    if (restored || todo.length) this.changed();
    const worker = async () => {
      while (
        todo.length &&
        !signal.aborted &&
        Date.now() >= this.blockedUntil
      ) {
        const id = todo.shift()!;
        this.attempts.set(id, Date.now() + 60000);
        const request = new AbortController();
        const abort = () => request.abort();
        signal.addEventListener("abort", abort, { once: true });
        const timer = setTimeout(abort, 5000);
        try {
          const response = await fetch(
            "/api/profile/get?" +
              new URLSearchParams({ id, steam: "1", game_id: "1" }),
            { credentials: "same-origin", signal: request.signal },
          );
          if ([401, 403, 429].includes(response.status)) {
            const retry = response.headers.get("Retry-After");
            const milliseconds =
              retry && /^\d+$/.test(retry)
                ? Number(retry) * 1000
                : retry
                  ? Date.parse(retry) - Date.now()
                  : 0;
            this.blockedUntil =
              Date.now() +
              Math.max(60000, Number.isFinite(milliseconds) ? milliseconds : 0);
            break;
          }
          if (!response.ok) continue;
          const profile = await response.json();
          if (signal.aborted) break;
          if (profile.id !== Number(id)) continue;
          const steam = steam64(profile.steamid);
          this.records.set(id, { steam, at: Date.now() });
          updated = true;
          this.links[id] = steam;
          this.changed();
        } catch {
          /* A failed lookup leaves other players and cached scouting usable. */
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", abort);
          this.loading.delete(id);
        }
      }
    };
    await Promise.all([worker(), worker()]);
    this.loading.clear();
    if (!signal.aborted && todo.length) this.changed();
    // Bound memory and persist only stable IDs and a verification time, never
    // profile bodies, usernames, cookies or session information.
    this.records = new Map(
      [...this.records]
        .filter(([, row]) => Date.now() - row.at < identityLifetime)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, 200),
    );
    if (this.attempts.size > 200)
      this.attempts = new Map([...this.attempts].slice(-200));
    if (updated) {
      try {
        await chrome.storage?.local.set({
          [identityKey]: Object.fromEntries(this.records),
        });
      } catch {}
    }
  }
  stop() {
    this.controller?.abort();
    this.loading.clear();
  }
}

// Read the same account endpoint Esplay uses for the signed-in session. We retain
// only the internal account ID; no session, contact details or account body is stored.
export class SessionIdentity {
  id: string | undefined;
  private attempted = 0;
  private pending?: Promise<void>;
  refresh(): Promise<void> {
    if (this.pending) return this.pending;
    if (Date.now() - this.attempted < 60000) return Promise.resolve();
    this.attempted = Date.now();
    this.pending = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const response = await fetch("/api/user/me", {
          method: "POST",
          body: new URLSearchParams({ flags: "0" }),
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          this.id = undefined;
          return;
        }
        if (!response.ok) return;
        const value = (await response.json()).id;
        this.id =
          Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
      } catch {
        /* A temporary outage must not suppress cached scouting. */
      } finally {
        clearTimeout(timeout);
      }
    })().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }
}

export function ownTeam(
  meta: Meta,
  settings: Settings,
  links: Record<string, string>,
  sessionId?: string,
) {
  if (sessionId)
    return meta.users.find((user) => String(user.id) === sessionId)?.team;
  return meta.users.find((user) =>
    settings.selfSteamId
      ? links[String(user.id)] === settings.selfSteamId
      : String(user.id) === settings.selfId,
  )?.team;
}
