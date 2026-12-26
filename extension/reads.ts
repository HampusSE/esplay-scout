import type { Entry } from "./brief";
import { element } from "./dom";
import { share, type Metric } from "./evidence";

type Read = {
  id: number;
  player: string;
  fact: string;
  count: string;
  rank: number;
  kind: string;
};

function usable(m: Metric) {
  if (
    !m.sufficient ||
    !m.matches ||
    m.matches < 3 ||
    m.denominator < 10 ||
    share(m) == null
  )
    return false;
  const last = m.date_range?.[1];
  if (!last) return false;
  const age = Date.now() - Date.parse(last);
  return Number.isFinite(age) && age <= 30 * 86400000 && age >= -86400000;
}

function read(entry: Entry, m: Metric, seconds: number): Read | undefined {
  if (!usable(m)) return;
  const ratio = m.numerator! / m.denominator;
  const name = entry.user.username;
  const count = m.numerator + "/" + m.denominator + " rundor";
  // A repeated area needs a clear lead. A tie is never a callout.
  if (
    m.metric === "position_" + seconds + "s" &&
    m.value &&
    ratio > 0.5 &&
    (m.ties ?? 1) === 1 &&
    !["partial", "unsupported"].includes(entry.report?.map_status || "") &&
    !/okänt område|radarcell|världscell|lika vanligt/i.test(m.value)
  ) {
    return {
      id: entry.user.id,
      player: name,
      fact: m.value + " efter " + seconds + " s",
      count,
      rank: ratio,
      kind: "position",
    };
  }
  if (m.metric === "opening_duel" && ratio >= 0.3)
    return {
      id: entry.user.id,
      player: name,
      fact: "Deltog i första duellen",
      count,
      rank: ratio,
      kind: "opening",
    };
  if (m.metric === "damage_0_20s" && ratio >= 0.5)
    return {
      id: entry.user.id,
      player: name,
      fact: "Gjorde skada inom 20 s",
      count,
      rank: ratio,
      kind: "damage",
    };
}

// Keep the briefing to two facts. Never add up independent player positions into a team setup.
export function reads(entries: Entry[], seconds: number) {
  const pool: Read[] = [];
  for (const entry of entries) {
    const report = entry.report;
    if (
      !report ||
      report.status !== "ready" ||
      report.freshness !== "recent" ||
      report.notice
    )
      continue;
    for (const metric of report.metrics ?? []) {
      const fact = read(entry, metric, seconds);
      if (fact) pool.push(fact);
    }
  }
  pool.sort(
    (a, b) =>
      b.rank - a.rank || a.player.localeCompare(b.player, "sv") || a.id - b.id,
  );
  const first = pool.find((r) => r.kind === "position") ?? pool[0];
  if (!first) return [];
  const others = pool.filter(
    (r) => r.id !== first.id && r.player !== first.player,
  );
  const second = others.find((r) => r.kind !== first.kind) ?? others[0];
  return second ? [first, second] : [first];
}

export function plain(text: string) {
  return text
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/[@<>`*_~|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function quickRead(
  entries: Entry[],
  map: string,
  side: string,
  seconds: number,
  team: string,
  detail?: (entry: Entry) => void,
) {
  const picks = reads(entries, seconds);
  if (!picks.length) return;
  const area = element("section");
  area.className = "quick-read";
  area.setAttribute("aria-label", "Inför rundan");
  const content = element("div");
  content.append(element("small", "INFÖR RUNDAN"));
  const lines = [plain(map) + " · " + team + " · " + side.toUpperCase()];
  for (const pick of picks) {
    const entry = entries.find((e) => e.user.id === pick.id);
    const line = detail && entry ? element("button") : element("p");
    if (line instanceof HTMLButtonElement && detail && entry) {
      line.type = "button";
      line.className = "read-detail";
      line.title = "Visa rapport för " + pick.player;
      line.onclick = () => detail(entry);
    }
    line.append(
      element("strong", pick.player),
      element("span", pick.fact),
      element("small", pick.count),
    );
    content.append(line);
    lines.push(
      plain(pick.player) + " · " + plain(pick.fact) + " (" + pick.count + ")",
    );
  }
  area.append(content, copyButton(area, lines));
  return area;
}

export function copyButton(
  area: HTMLElement,
  lines: string[],
  label = "Kopiera",
) {
  const copy = element("button", label);
  copy.type = "button";
  copy.title = "Kopiera de här observationerna till laget";
  copy.setAttribute("aria-live", "polite");
  copy.onclick = async (e) => {
    if (!e.isTrusted) return;
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      area.querySelector("textarea")?.remove();
      copy.textContent = "Kopierat";
      window.setTimeout(() => {
        copy.textContent = label;
      }, 1800);
    } catch {
      let manual = area.querySelector("textarea");
      if (!manual) {
        manual = element("textarea");
        manual.readOnly = true;
        manual.setAttribute("aria-label", "Kopiera manuellt");
        manual.value = text;
        area.append(manual);
      }
      manual.focus();
      manual.select();
      copy.textContent = "Markera";
    }
  };
  return copy;
}
