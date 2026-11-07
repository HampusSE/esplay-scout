import type { Settings } from "./settings";
export type User = { id: number; username: string; team?: number };
export type Meta = { map_id?: number; users: User[] };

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
