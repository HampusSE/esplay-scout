import type { User } from "./identity";

export type Slot = { anchor: HTMLAnchorElement; container: HTMLElement };
export type Player = { user: User; slot?: Slot };
const modern =
  '.hs-anchor,[class*="h-[46px]"],[class*="h-[52px]"],[class*="h-[56px]"],.group.bg-cover,.group.bg-center';
export const overtime = () =>
  document.documentElement.hasAttribute("data-fo") ||
  !!document.querySelector(".hs-stat[data-fo-ui],#hs-radar[data-fo-ui]");

function nameKey(name: string) {
  return name.normalize("NFC").toLowerCase();
}

function profileName(a: HTMLAnchorElement) {
  try {
    if (a.origin !== location.origin) return;
    const slug = /^\/u\/([^/]+)\/?$/.exec(a.pathname)?.[1];
    if (!slug) return;
    const name = nameKey(decodeURIComponent(slug));
    if (nameKey(a.textContent?.trim() || "") === name) return name;
  } catch {
    /* Ignore incomplete URL escapes during a render. */
  }
}

export function roster(users: User[]): Player[] {
  const players: Player[] = users
    .filter(
      (u) =>
        u &&
        Number.isSafeInteger(u.id) &&
        u.id > 0 &&
        typeof u.username === "string" &&
        u.username.trim() &&
        (u.team === 1 || u.team === 2),
    )
    .slice(0, 20)
    .map((user) => ({ user }));
  const unique = players.filter((p) =>
    players.every(
      (q) =>
        q === p ||
        (q.user.id !== p.user.id &&
          nameKey(q.user.username) !== nameKey(p.user.username)),
    ),
  );
  const root = document.querySelector(".root-outlet") || document;
  const byName = new Map(unique.map((p) => [nameKey(p.user.username), p]));
  const claimed = new Set<HTMLElement>();
  for (const a of Array.from(
    root.querySelectorAll<HTMLAnchorElement>('a[href*="/u/"]'),
  )) {
    if (
      a.closest(
        "[data-fo-ui],footer,nav,dialog,[role=dialog],.hs-panel,[aria-hidden=true]",
      )
    )
      continue;
    const player = byName.get(profileName(a) || "");
    if (!player || player.slot || !a.getClientRects().length) continue;
    const row = a.closest<HTMLElement>("div.truncate.pl-1.py-1");
    const slot = a.closest<HTMLElement>(modern);
    const holder = a.closest<HTMLElement>(".contents > *");
    if (
      slot?.classList.contains("hs-anchor") ||
      holder?.classList.contains("hs-anchor")
    )
      continue;
    const box = slot || holder;
    if (!row && (!box || !box.querySelector('a[href^="/u/"] .bg-cover')))
      continue;
    const parent = a.parentElement;
    const container =
      row && parent?.parentElement && row.contains(parent.parentElement)
        ? parent.parentElement
        : row || parent;
    if (
      !container ||
      container.matches("a,button") ||
      container.closest("a,button") ||
      claimed.has(container)
    )
      continue;
    claimed.add(container);
    player.slot = { anchor: a, container };
  }
  return unique;
}
