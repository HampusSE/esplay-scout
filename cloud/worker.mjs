// Shared analytics API. Native demo parsing stays on the contributor's computer.
const metrics = new Set([
  "position_0s",
  "position_10s",
  "position_20s",
  "position_30s",
  "areas_10_30s",
  "opening_duel",
  "damage_0_20s",
]);
const steam = /^\d{17}$/;
const esplay = /^\d{1,12}$/;
const hash = /^[a-f0-9]{64}$/;
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function digest(text) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export function validatePacket(p) {
  if (
    !p ||
    !hash.test(p.match_hash) ||
    p.analysis_version !== 1 ||
    !hash.test(p.geometry_version) ||
    !/^((de|cs|ar)_[\w-]+|workshop:\d+)$/.test(p.map)
  )
    throw Error("Invalid packet");
  if (p.provider_id != null && !/^[A-Za-z0-9_-]{4,100}$/.test(p.provider_id))
    throw Error("Invalid provider ID");
  if (
    p.played_at != null &&
    (!Number.isFinite(Date.parse(p.played_at)) ||
      Date.parse(p.played_at) > Date.now() + 86400000)
  )
    throw Error("Invalid date");
  if (
    !Array.isArray(p.observations) ||
    p.observations.length > 2500 ||
    !p.observations.length
  )
    throw Error("Invalid observations");
  const seen = new Set();
  const players = new Set();
  const observations = p.observations.map((o) => {
    if (
      !steam.test(o.player_id) ||
      !["ct", "t"].includes(o.side) ||
      !Number.isInteger(o.round) ||
      o.round < 1 ||
      o.round > 200 ||
      !metrics.has(o.metric)
    )
      throw Error("Invalid observation");
    if (
      o.value != null &&
      (typeof o.value !== "string" ||
        o.value.length > 300 ||
        /[\x00-\x1f]/.test(o.value) ||
        /världscell|radarcell|okänt område/i.test(o.value))
    )
      throw Error("Invalid place");
    const key = [o.player_id, o.side, o.round, o.metric].join("|");
    if (seen.has(key)) throw Error("Duplicate observation");
    seen.add(key);
    players.add(o.player_id);
    const result = {
      player_id: o.player_id,
      round: o.round,
      side: o.side,
      metric: o.metric,
      value: o.value ?? null,
    };
    for (const key of ["x", "y", "z"])
      if (o[key] != null) {
        if (
          typeof o[key] !== "number" ||
          !Number.isFinite(o[key]) ||
          Math.abs(o[key]) > 1000000
        )
          throw Error("Invalid coordinate");
        result[key] = o[key];
      }
    return result;
  });
  if (players.size > 64) throw Error("Too many players");
  const identities = (p.identities || []).map((i) => {
    if (
      !esplay.test(i.esplay_id) ||
      !steam.test(i.steam_id) ||
      !players.has(i.steam_id) ||
      !hash.test(i.proof_hash)
    )
      throw Error("Invalid identity");
    return {
      esplay_id: i.esplay_id,
      steam_id: i.steam_id,
      proof_hash: i.proof_hash,
    };
  });
  if (identities.length > 64) throw Error("Too many identities");
  return {
    match_hash: p.match_hash,
    provider_id: p.provider_id || null,
    map: p.map,
    played_at: p.played_at || null,
    geometry_version: p.geometry_version,
    analysis_version: 1,
    observations,
    identities,
    players: [...players],
  };
}
export default {
  async scheduled(_event, env) {
    await env.DB.batch([
      env.DB.prepare(
        "DELETE FROM matches WHERE julianday(created_at) < julianday('now','-90 days') OR (played_at IS NOT NULL AND julianday(played_at) < julianday('now','-90 days'))",
      ),
      env.DB.prepare(
        "DELETE FROM identities WHERE steam_id NOT IN (SELECT player_id FROM match_players)",
      ),
    ]);
  },
  async fetch(request, env) {
    const u = new URL(request.url);
    if (u.pathname === "/health")
      return json({
        status: "ok",
        sharing_enabled: env.SHARING_ALLOWED === "true",
      });
    const token = request.headers
      .get("Authorization")
      ?.match(/^Bearer (.{16,200})$/)?.[1];
    if (!token) return json({ error: "unauthorized" }, 401);
    const member = await env.DB.prepare(
      "SELECT id,can_write FROM members WHERE token_hash=? AND revoked=0",
    )
      .bind(await digest(token))
      .first();
    if (!member) return json({ error: "unauthorized" }, 401);
    try {
      if (request.method === "GET" && u.pathname === "/v1/identities") {
        const ids = (u.searchParams.get("ids") || "").split(",");
        if (ids.length > 10 || ids.some((i) => !esplay.test(i)))
          return json({ error: "invalid_ids" }, 400);
        const rows = await env.DB.prepare(
          `SELECT esplay_id,steam_id,proof_hash FROM identities WHERE esplay_id IN (${ids.map(() => "?").join(",")})`,
        )
          .bind(...ids)
          .all();
        return json({ identities: rows.results });
      }
      if (request.method === "GET" && u.pathname.startsWith("/v1/matches/")) {
        const id = u.pathname.split("/").at(-1);
        if (!hash.test(id)) return json({ error: "invalid_id" }, 400);
        const row = await env.DB.prepare(
          "SELECT * FROM matches WHERE id=? AND analysis_version=1",
        )
          .bind(id)
          .first();
        if (!row) return json({ error: "not_found" }, 404);
        return json({
          match_hash: row.id,
          provider_id: row.provider_id,
          map: row.map,
          played_at: row.played_at,
          geometry_version: row.geometry_version,
          analysis_version: row.analysis_version,
          observations: JSON.parse(row.observations),
        });
      }
      if (request.method === "GET" && u.pathname === "/v1/observations") {
        const player = u.searchParams.get("player_id"),
          map = u.searchParams.get("map");
        if (!steam.test(player || "") || !map || map.length > 80)
          return json({ error: "invalid_query" }, 400);
        const rows = await env.DB.prepare(
          "SELECT m.id,m.provider_id,m.map,m.played_at,m.geometry_version,m.analysis_version,m.observations FROM match_players p JOIN matches m ON m.id=p.match_id WHERE p.player_id=? AND p.map=? AND m.analysis_version=1 ORDER BY m.played_at DESC,m.created_at DESC LIMIT 10",
        )
          .bind(player, map)
          .all();
        return json({
          matches: rows.results.map((r) => ({
            ...r,
            match_hash: r.id,
            observations: JSON.parse(r.observations).filter(
              (o) => o.player_id === player,
            ),
          })),
        });
      }
      if (request.method === "POST" && u.pathname === "/v1/contributions") {
        if (
          !member.can_write ||
          env.SHARING_ALLOWED !== "true" ||
          !env.APPROVAL_REFERENCE
        )
          return json({ error: "sharing_not_approved" }, 403);
        if (Number(request.headers.get("content-length") || 0) > 512 * 1024)
          return json({ error: "too_large" }, 413);
        const reader = request.body?.getReader();
        if (!reader) return json({ error: "invalid_json" }, 400);
        const chunks = [];
        let size = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 512 * 1024) {
            await reader.cancel();
            return json({ error: "too_large" }, 413);
          }
          chunks.push(value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        const raw = new TextDecoder().decode(bytes);
        const input = JSON.parse(raw);
        if (
          input.consent_version !== "scout-share-v1" ||
          input.rights_reference !== env.APPROVAL_REFERENCE
        )
          return json({ error: "consent_or_rights_required" }, 403);
        const p = validatePacket(input);
        for (const i of p.identities) {
          const known = await env.DB.prepare(
            "SELECT steam_id FROM identities WHERE esplay_id=?",
          )
            .bind(i.esplay_id)
            .first();
          if (known && known.steam_id !== i.steam_id)
            return json({ error: "identity_conflict" }, 409);
        }
        const known = await env.DB.prepare(
          "SELECT id FROM matches WHERE id=? OR (provider_id IS NOT NULL AND provider_id=?)",
        )
          .bind(p.match_hash, p.provider_id)
          .first();
        if (known) {
          const updates = p.identities.map((i) =>
            env.DB.prepare(
              "INSERT OR IGNORE INTO identities(esplay_id,steam_id,proof_hash,uploaded_by) VALUES(?,?,?,?)",
            ).bind(i.esplay_id, i.steam_id, i.proof_hash, member.id),
          );
          if (p.provider_id)
            updates.push(
              env.DB.prepare(
                "UPDATE matches SET provider_id=COALESCE(provider_id,?) WHERE id=?",
              ).bind(p.provider_id, known.id),
            );
          if (updates.length) await env.DB.batch(updates);
          return json({ status: "duplicate", match_hash: known.id });
        }
        const queries = [
          env.DB.prepare(
            "INSERT OR IGNORE INTO matches(id,provider_id,analysis_version,map,played_at,geometry_version,observations,uploaded_by) VALUES(?,?,?,?,?,?,?,?)",
          ).bind(
            p.match_hash,
            p.provider_id,
            1,
            p.map,
            p.played_at,
            p.geometry_version,
            JSON.stringify(p.observations),
            member.id,
          ),
        ];
        for (const id of p.players)
          queries.push(
            env.DB.prepare(
              "INSERT OR IGNORE INTO match_players(match_id,player_id,map) VALUES(?,?,?)",
            ).bind(p.match_hash, id, p.map),
          );
        for (const i of p.identities)
          queries.push(
            env.DB.prepare(
              "INSERT OR IGNORE INTO identities(esplay_id,steam_id,proof_hash,uploaded_by) VALUES(?,?,?,?)",
            ).bind(i.esplay_id, i.steam_id, i.proof_hash, member.id),
          );
        await env.DB.batch(queries);
        return json({ status: "stored", match_hash: p.match_hash }, 201);
      }
      return json({ error: "not_found" }, 404);
    } catch (error) {
      return json(
        {
          error:
            error instanceof SyntaxError
              ? "invalid_json"
              : "invalid_or_conflicting_data",
        },
        400,
      );
    }
  },
};
