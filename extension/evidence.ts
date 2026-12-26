import { element } from "./dom";
import styles from "./evidence.css";

export type Metric = {
  metric: string;
  value?: string | null;
  confidence?: string;
  denominator: number;
  numerator?: number;
  matches?: number;
  sufficient: boolean;
  date_range?: [string, string] | null;
  distribution?: { label: string; rounds: number }[];
  located?: number;
  ties?: number;
};

export type Scout = {
  status: string;
  text: string;
  reason?: string;
  freshness?: string;
  notice?: string;
  matches?: number;
  metrics?: Metric[];
  tags?: string[];
  updated_at?: string;
  map_status?: string;
  latest_match?: {
    played_at?: string;
    limitations?: string[];
    metrics?: Metric[];
    tags?: string[];
  };
};

export function sample(matches?: number) {
  return matches === 1
    ? "1 match"
    : matches
      ? matches + " matcher"
      : "Inga matcher";
}

export function quality(report: Scout) {
  const notes = new Set<string>();
  if (report.notice) notes.add(report.notice);
  if (report.status === "single_match" && !report.notice?.includes("1 match"))
    notes.add("Enbart en match");
  if (report.freshness === "stale") notes.add("Äldre underlag");
  if (report.freshness === "unknown") notes.add("Matchdatum saknas");
  if (report.map_status === "partial") notes.add("Begränsad karttäckning");
  return [...notes].join(" · ");
}

export function share(m: Metric) {
  const n = m.numerator;
  if (
    n == null ||
    !Number.isSafeInteger(n) ||
    !Number.isSafeInteger(m.denominator) ||
    m.denominator <= 0 ||
    n < 0 ||
    n > m.denominator
  )
    return;
  return Math.round((100 * n) / m.denominator);
}

export function position(m: Metric) {
  const choices = m.distribution?.filter((d) => d.rounds === m.numerator) ?? [];
  if (choices.length > 1 && m.ties === choices.length)
    return choices.map((d) => d.label).join(" / ") + " · lika ofta";
  return m.value || "Område saknas";
}

function metricTitle(m: Metric) {
  switch (m.metric) {
    case "opening_duel":
      return "Deltog i första duellen";
    case "damage_0_20s":
      return "Gjorde skada inom 20 s";
    case "areas_10_30s":
      return "Samma runda · 10, 20 och 30 s";
    case "position_0s":
      return "Vid rundstart";
    default: {
      const match = /^position_(\d+)s$/.exec(m.metric);
      return match ? match[1] + " s efter start" : "Observation";
    }
  }
}

function metricRow(metric: Metric, report: Scout, single: boolean) {
  const node = element("section");
  node.className = "ev-row";
  const spatial =
    metric.metric?.startsWith("position_") || metric.metric === "areas_10_30s";
  const title = element("div");
  title.className = "ev-title";
  const label = element("div");
  if (spatial) label.append(element("small", metricTitle(metric)));
  label.append(
    element("strong", spatial ? position(metric) : metricTitle(metric)),
  );
  const pct = share(metric);
  title.append(label, element("b", pct == null ? "" : pct + " %"));
  node.append(title);
  if (pct != null) {
    const track = element("div"),
      fill = element("i");
    track.className = "ev-track";
    fill.style.width = pct + "%";
    track.append(fill);
    node.append(track);
  }
  const count =
    (pct == null ? "" : metric.numerator + "/") +
    metric.denominator +
    " rundor";
  const basis = single
    ? "Observerat i en match"
    : sample(metric.matches ?? report.matches) +
      (metric.sufficient ? "" : " · Begränsat underlag");
  node.append(element("small", count + " · " + basis));
  if (spatial && metric.distribution?.length) {
    const parts = metric.distribution
      .slice((metric.ties || 0) > 1 ? 0 : 1)
      .map((d) => d.label + " " + d.rounds + "/" + metric.denominator);
    if (metric.located != null && metric.located < metric.denominator)
      parts.push(
        "Utan områdesnamn " +
          (metric.denominator - metric.located) +
          "/" +
          metric.denominator,
      );
    if (parts.length) node.append(element("small", parts.join(" · ")));
  }
  return node;
}

export function evidence(report: Scout) {
  const root = element("div");
  root.className = "ev";
  const style = element("style", styles);
  const latest = report.latest_match;
  const intro = element("div");
  const main = element("div");
  const choices = element("div");
  choices.className = "ev-tabs";
  function show(single: boolean) {
    const metrics =
      (single ? latest?.metrics : report.metrics) || report.metrics || [];
    const caption =
      single && latest?.tags?.length ? latest.tags.join(" · ") : report.text;
    intro.replaceChildren(element("p", caption));
    const note = quality(report);
    if (note) intro.append(element("small", note));
    if (!single) {
      const dates = metrics
        .flatMap((m) => m.date_range || [])
        .filter((d) => Number.isFinite(Date.parse(d)))
        .sort();
      if (dates.length) {
        const dateLabels = [
          ...new Set([
            dates[0].slice(0, 10),
            dates[dates.length - 1].slice(0, 10),
          ]),
        ];
        intro.append(
          element("small", "Matchdatum " + dateLabels.join(" till ")),
        );
      }
    }
    if (single && latest) {
      if (latest.played_at && Number.isFinite(Date.parse(latest.played_at)))
        intro.append(
          element(
            "small",
            "Matchdatum " +
              new Date(latest.played_at).toLocaleDateString("sv-SE"),
          ),
        );
      for (const limitation of latest.limitations || [])
        intro.append(element("small", limitation));
    }
    if (report.reason === "identity_unlinked")
      intro.append(
        element(
          "small",
          "Koppla en verifierad Steam-profil i Scout för att läsa demodata.",
        ),
      );
    main.replaceChildren(...metrics.map((m) => metricRow(m, report, single)));
    if (metrics.some((m) => m.metric === "opening_duel"))
      main.append(
        element(
          "small",
          "Första duellen räknar både skytten och den som blev skjuten.",
        ),
      );
    if (metrics.some((m) => m.metric?.startsWith("position_")))
      main.append(
        element(
          "small",
          "Varje tidpunkt räknas för sig. Bara levande spelare med en uppmätt position ingår.",
        ),
      );
    choices
      .querySelectorAll("button")
      .forEach((b, i) =>
        b.setAttribute("aria-pressed", String(single === (i === 1))),
      );
  }
  if (
    report.status !== "single_match" &&
    latest?.metrics?.length &&
    report.metrics?.length
  ) {
    for (const [i, title] of ["Alla matcher", "Senaste matchen"].entries()) {
      const button = element(
        "button",
        i === 1 && !latest.played_at ? "Senast analyserad" : title,
      );
      button.type = "button";
      button.onclick = () => show(i === 1);
      choices.append(button);
    }
  }
  root.append(style, choices, intro, main);
  show(report.status === "single_match");
  return root;
}
