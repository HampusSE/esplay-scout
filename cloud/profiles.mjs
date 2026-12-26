// Compact per-match counts keep lobby reads small; raw positions stay in the
// canonical match packet and are never sent to a reader-only extension.
export function metricCounts(observations, player) {
  const result = new Map();
  for (const row of observations) {
    if (row.player_id !== player) continue;
    const key = row.side + ":" + row.metric;
    const group = result.get(key) || {
      side: row.side,
      metric: row.metric,
      denominator: 0,
      counts: Object.create(null),
    };
    group.denominator++;
    if (row.value != null)
      group.counts[row.value] = (group.counts[row.value] || 0) + 1;
    result.set(key, group);
  }
  return [...result.values()];
}
export function compactProfile(
  matches,
  side,
  now = Date.now(),
  singleOnly = false,
  mapName = "kart",
) {
  const groups = new Map();
  for (const match of matches) {
    for (const metric of JSON.parse(match.metrics || "[]")) {
      if (metric.side !== side) continue;
      const group = groups.get(metric.metric) || {
        metric: metric.metric,
        denominator: 0,
        counts: Object.create(null),
        matches: 0,
        dates: [],
      };
      group.denominator += metric.denominator;
      group.matches++;
      if (match.played_at) group.dates.push(match.played_at);
      for (const [label, n] of Object.entries(metric.counts))
        group.counts[label] = (group.counts[label] || 0) + n;
      groups.set(metric.metric, group);
    }
  }
  const metrics = [...groups.values()].map((group) => {
    const spatial = group.metric.startsWith("position_");
    const ranked = Object.entries(group.counts)
      .filter(
        ([label]) =>
          !spatial ||
          (!!label && !/världscell|radarcell|okänt område/i.test(label)),
      )
      .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));
    const best = ranked[0];
    const ties = ranked.filter(([, n]) => n === best[1]).length;
    const areas = spatial
      ? {
          located: ranked.reduce((sum, [, n]) => sum + n, 0),
          ties,
          distribution: ranked
            .slice(0, 3)
            .map(([label, rounds]) => ({ label, rounds })),
        }
      : {};
    const binary =
      group.metric === "opening_duel"
        ? "Deltar"
        : group.metric === "damage_0_20s"
          ? "Gör skada"
          : undefined;
    const value = binary
      ? binary === "Deltar"
        ? "Deltar i första duellen"
        : "Gör skada under första 20 sekunderna"
      : spatial && ties > 1
        ? "Lika vanligt i " + ties + " områden"
        : best?.[0] || null;
    const numerator = binary ? group.counts[binary] || 0 : best?.[1] || 0;
    group.dates.sort();
    const sufficient =
      group.denominator >= 10 && group.matches >= 3 && value !== null;
    return {
      metric: group.metric,
      value,
      numerator,
      ...areas,
      denominator: group.denominator,
      matches: group.matches,
      sufficient,
      confidence: sufficient ? "måttligt underlag" : "begränsat underlag",
      date_range: group.dates.length
        ? [group.dates[0], group.dates.at(-1)]
        : null,
    };
  });
  const positions = metrics.filter(
    (m) => m.sufficient && m.value && m.metric.startsWith("position_"),
  );
  const position =
    positions.find((m) => m.metric === "position_20s") ||
    positions.find((m) => m.metric === "position_10s") ||
    positions[0];
  const duel = metrics.find((m) => m.metric === "opening_duel" && m.sufficient);
  const tags = [];
  if (position)
    tags.push(`${position.value} vid ${position.metric.slice(9, -1)} s`);
  if (duel)
    tags.push(
      `Första duellen ${Math.round((duel.numerator / duel.denominator) * 100)} %`,
    );
  const dates = matches
    .map((m) => m.played_at)
    .filter(Boolean)
    .sort();
  const latest = singleOnly ? null : singleMatchReport(matches, side, mapName);
  const fallback = !tags.length && latest?.tags.length;
  return {
    status: fallback
      ? "single_match"
      : metrics.some((m) => m.sufficient)
        ? "ready"
        : "insufficient",
    text: fallback
      ? latest.text
      : tags.join(" · ") || "Ingen mätbar observation på vald sida",
    tags: fallback ? latest.tags : tags,
    metrics: fallback ? latest.metrics : metrics,
    matches: fallback ? 1 : Math.max(0, ...metrics.map((m) => m.matches)),
    latest_match: latest,
    ...(fallback ? { notice: "1 match · inget fastställt spelmönster" } : {}),
    freshness: !dates.length
      ? "unknown"
      : now - Date.parse(dates.at(-1)) > 30 * 86400000
        ? "stale"
        : "recent",
    updated_at: matches
      .map(
        (m) =>
          m.created_at.replace(" ", "T") +
          (m.created_at.endsWith("Z") ? "" : "Z"),
      )
      .sort()
      .at(-1),
  };
}
export function singleMatchReport(matches, side, mapName) {
  if (!matches.length) return null;
  const dated = matches.every((m) => m.played_at);
  const latest = [...matches].sort((a, b) =>
    String(dated ? b.played_at : b.created_at).localeCompare(
      String(dated ? a.played_at : a.created_at),
    ),
  )[0];
  const metrics = compactProfile([latest], side, Date.now(), true)
    .metrics.filter((m) => m.value !== null)
    .map((m) => ({
      ...m,
      sufficient: false,
      confidence: "En match · observation, inte spelmönster",
    }));
  const positions = metrics.filter((m) => m.metric.startsWith("position_"));
  const position =
    positions.find((m) => m.metric === "position_20s") ||
    positions.find((m) => m.metric === "position_10s") ||
    positions[0];
  const duel = metrics.find((m) => m.metric === "opening_duel");
  const damage = metrics.find((m) => m.metric === "damage_0_20s");
  const parts = [];
  if (position)
    parts.push(
      `${position.value} vid ${position.metric.slice(9, -1)} s: ${position.numerator}/${position.denominator} rundor`,
    );
  if (duel)
    parts.push(`Första duellen: ${duel.numerator}/${duel.denominator} rundor`);
  if (!parts.length && damage)
    parts.push(
      `Skada inom 20 s: ${damage.numerator}/${damage.denominator} rundor`,
    );
  const prefix = dated
    ? `Senaste ${mapName}-matchen i underlaget`
    : `Senast analyserade ${mapName}-matchen`;
  return {
    scope: dated ? "latest_known_match" : "latest_analyzed_match",
    source_id: latest.provider_id || latest.source_id || null,
    played_at: latest.played_at,
    metrics,
    tags: parts.length ? [prefix + ": " + parts[0], ...parts.slice(1)] : [],
    text: prefix + ": " + parts.join(" · "),
    limitations: [
      "En match visar vad som observerades, inte hur spelaren brukar spela.",
      "Endast mätbara rundor ingår; delade observationer kan vara partiella.",
    ],
  };
}
export async function lobbyProfiles(db, ids, map, side) {
  const esplayIds = ids
    .filter((id) => id.startsWith("esplay:"))
    .map((id) => id.slice(7));
  const links = esplayIds.length
    ? (
        await db
          .prepare(
            `SELECT esplay_id,steam_id FROM identities WHERE esplay_id IN (${esplayIds.map(() => "?").join(",")})`,
          )
          .bind(...esplayIds)
          .all()
      ).results
    : [];
  const identities = Object.fromEntries(
    links.map((row) => [row.esplay_id, row.steam_id]),
  );
  const resolved = Object.fromEntries(
    ids.map((id) => [
      id,
      id.startsWith("esplay:") ? identities[id.slice(7)] : id,
    ]),
  );
  const players = [...new Set(Object.values(resolved).filter(Boolean))];
  let rows = [];
  if (map && players.length) {
    rows = (
      await db
        .prepare(
          `WITH recent AS (
      SELECT p.player_id,p.metrics,m.provider_id,m.id AS source_id,m.played_at,COALESCE(m.updated_at,m.created_at) AS created_at,
      ROW_NUMBER() OVER(PARTITION BY p.player_id ORDER BY m.played_at DESC,m.created_at DESC) AS rank
      FROM match_players p JOIN matches m ON m.id=p.match_id
      WHERE p.player_id IN (${players.map(() => "?").join(",")}) AND p.map=? AND m.analysis_version=1
      AND julianday(m.created_at)>=julianday('now','-90 days')
      AND (m.played_at IS NULL OR julianday(m.played_at)>=julianday('now','-90 days'))
    ) SELECT * FROM recent WHERE rank<=10`,
        )
        .bind(...players, map)
        .all()
    ).results;
  }
  return {
    identities,
    profiles: Object.fromEntries(
      ids.map((id) => {
        if (!resolved[id])
          return [
            id,
            {
              status: "missing",
              reason: "identity_unlinked",
              text: "Steam-koppling saknas",
            },
          ];
        if (!map) return [id, { status: "waiting", text: "Inväntar kartval" }];
        const matches = rows.filter((row) => row.player_id === resolved[id]);
        return [
          id,
          matches.length
            ? compactProfile(
                matches,
                side,
                Date.now(),
                false,
                map.replace(/^de_/, "").replace(/^./, (c) => c.toUpperCase()),
              )
            : { status: "missing", text: "Ingen delad kartdata" },
        ];
      }),
    ),
  };
}
