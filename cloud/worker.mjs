import { metricCounts, lobbyProfiles } from "./profiles.mjs";
import maps from "./maps.json" with { type: "json" };
import { centralAnalysis } from "./central-analysis.mjs";
import { redeemAccess } from "./access.mjs";
// Shared analytics API and coordination for optional central native parsing.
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
  if (
    p.analysis_revision != null &&
    (!Number.isInteger(p.analysis_revision) ||
      p.analysis_revision < 1 ||
      p.analysis_revision > 100000)
  )
    throw Error("Invalid analysis revision");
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
    analysis_revision: p.analysis_revision || 1,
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
      env.DB.prepare(
        "UPDATE analysis_jobs SET status='failed',reason='lease_expired',source_cipher=NULL,lease_hash=NULL,slot=NULL WHERE slot=1 AND expires_at<unixepoch()",
      ),
      env.DB.prepare(
        "DELETE FROM analysis_jobs WHERE slot IS NULL AND updated_at<unixepoch()-86400",
      ),
      env.DB.prepare(
        "DELETE FROM analysis_requests WHERE created_at<unixepoch()-172800",
      ),
      env.DB.prepare(
        "DELETE FROM access_invites WHERE used_by IS NULL AND expires_at<unixepoch()",
      ),
    ]);
  },
  async fetch(request, env) {
    const u = new URL(request.url);
    if (
      ["GET", "HEAD"].includes(request.method) &&
      ["/", "/privacy", "/privacy.html", "/sitemap.xml"].includes(u.pathname) &&
      env.ASSETS
    ) {
      const page = new URL(u);
      const response = await env.ASSETS.fetch(new Request(page, request));
      const headers = new Headers(response.headers);
      headers.set(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      );
      return new Response(response.body, { status: response.status, headers });
    }
    if (u.pathname === "/health")
      return json({
        status: "ok",
        sharing_enabled: env.SHARING_ALLOWED === "true",
      });
    if (
      env.INGRESS_LIMIT &&
      !(
        await env.INGRESS_LIMIT.limit({
          key: request.headers.get("CF-Connecting-IP") || "unknown",
        })
      ).success
    )
      return new Response(JSON.stringify({ error: "rate_limited" }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "60" },
      });
    const activation = await redeemAccess(request, env, digest);
    if (activation) return activation;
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
    if (
      env.MEMBER_LIMIT &&
      !(await env.MEMBER_LIMIT.limit({ key: member.id })).success
    )
      return new Response(JSON.stringify({ error: "rate_limited" }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "60" },
      });
    if (
      !member.can_write &&
      (u.pathname === "/v1/observations" ||
        u.pathname.startsWith("/v1/matches/") ||
        u.pathname.startsWith("/v1/sources/"))
    )
      return json({ error: "contributor_access_required" }, 403);
    try {
      const central = await centralAnalysis(
        request,
        env,
        member,
        digest,
        new Set(Object.keys(maps)),
      );
      if (central) return central;
      if (request.method === "GET" && u.pathname === "/v1/maps")
        return json(maps);
      if (request.method === "GET" && u.pathname === "/v1/players") {
        const cursor = u.searchParams.get("cursor") || "";
        if (cursor && !steam.test(cursor))
          return json({ error: "invalid_cursor" }, 400);
        const rows = (
          await env.DB.prepare(
            `SELECT p.player_id AS id, COUNT(DISTINCT m.id) AS matches,
          GROUP_CONCAT(DISTINCT p.map) AS map_keys FROM match_players p JOIN matches m ON m.id=p.match_id
          WHERE p.player_id>? AND m.analysis_version=1
          AND julianday(m.created_at)>=julianday('now','-90 days')
          AND (m.played_at IS NULL OR julianday(m.played_at)>=julianday('now','-90 days'))
          GROUP BY p.player_id ORDER BY p.player_id LIMIT 51`,
          )
            .bind(cursor)
            .all()
        ).results;
        return json({
          players: rows.slice(0, 50).map((r) => ({
            id: r.id,
            matches: r.matches,
            maps: r.map_keys.split(","),
          })),
          next_cursor: rows.length > 50 ? rows[49].id : null,
        });
      }
      if (request.method === "GET" && u.pathname === "/v1/scouting") {
        const ids = [...new Set((u.searchParams.get("ids") || "").split(","))];
        const map = u.searchParams.get("map"),
          side = u.searchParams.get("side") || "ct";
        if (
          !ids.length ||
          ids.length > 10 ||
          ids.some((id) => !/^(esplay:\d{1,12}|\d{17})$/.test(id)) ||
          !["ct", "t"].includes(side) ||
          (map && !maps[map])
        )
          return json({ error: "invalid_query" }, 400);
        return json(await lobbyProfiles(env.DB, ids, map, side));
      }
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
      if (
        request.method === "GET" &&
        (u.pathname.startsWith("/v1/matches/") ||
          u.pathname.startsWith("/v1/sources/"))
      ) {
        const id = u.pathname.split("/").at(-1);
        const bySource = u.pathname.startsWith("/v1/sources/");
        if (
          !(bySource ? /^[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}$/ : hash).test(
            id,
          )
        )
          return json({ error: "invalid_id" }, 400);
        const row = await env.DB.prepare(
          `SELECT * FROM matches WHERE ${bySource ? "provider_id" : "id"}=? AND analysis_version=1 AND julianday(created_at)>=julianday('now','-90 days') AND (played_at IS NULL OR julianday(played_at)>=julianday('now','-90 days'))`,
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
          analysis_revision: row.analysis_revision,
          reusable: !row.restricted,
          observations: JSON.parse(row.observations),
        });
      }
      if (request.method === "GET" && u.pathname === "/v1/observations") {
        const player = u.searchParams.get("player_id"),
          map = u.searchParams.get("map");
        if (!steam.test(player || "") || !map || map.length > 80)
          return json({ error: "invalid_query" }, 400);
        const rows = await env.DB.prepare(
          "SELECT m.id,m.provider_id,m.map,m.played_at,m.geometry_version,m.analysis_version,m.analysis_revision,m.observations FROM match_players p JOIN matches m ON m.id=p.match_id WHERE p.player_id=? AND p.map=? AND m.analysis_version=1 AND julianday(m.created_at)>=julianday('now','-90 days') AND (m.played_at IS NULL OR julianday(m.played_at)>=julianday('now','-90 days')) ORDER BY m.played_at DESC,m.created_at DESC LIMIT 10",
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
        const excluded = (
          await env.DB.prepare(
            `SELECT player_id FROM excluded_players WHERE player_id IN (${p.players.map(() => "?").join(",")})`,
          )
            .bind(...p.players)
            .all()
        ).results.map((row) => row.player_id);
        const restricted = excluded.length > 0;
        if (restricted) {
          p.observations = p.observations.filter(
            (row) => !excluded.includes(row.player_id),
          );
          p.identities = p.identities.filter(
            (row) => !excluded.includes(row.steam_id),
          );
          p.players = p.players.filter((id) => !excluded.includes(id));
          if (!p.players.length) return json({ status: "excluded" });
        }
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
          const revision = await env.DB.prepare(
            "SELECT geometry_version,analysis_version,analysis_revision FROM matches WHERE id=?",
          )
            .bind(known.id)
            .first();
          if (p.analysis_revision < revision.analysis_revision)
            return json({ error: "stale_analysis_revision" }, 409);
          if (p.analysis_revision > revision.analysis_revision) {
            if (known.id !== p.match_hash)
              return json({ error: "provider_revision_conflict" }, 409);
            const nonce = crypto.randomUUID();
            const updates = [
              env.DB.prepare(
                "UPDATE matches SET analysis_revision=?,geometry_version=?,provider_id=COALESCE(provider_id,?),map=?,played_at=?,observations=?,uploaded_by=?,restricted=?,updated_at=CURRENT_TIMESTAMP,update_nonce=? WHERE id=? AND analysis_revision<?",
              ).bind(
                p.analysis_revision,
                p.geometry_version,
                p.provider_id,
                p.map,
                p.played_at,
                JSON.stringify(p.observations),
                member.id,
                restricted ? 1 : 0,
                nonce,
                known.id,
                p.analysis_revision,
              ),
              env.DB.prepare(
                "DELETE FROM match_players WHERE match_id=? AND EXISTS(SELECT 1 FROM matches WHERE id=? AND update_nonce=?)",
              ).bind(known.id, known.id, nonce),
            ];
            for (const id of p.players)
              updates.push(
                env.DB.prepare(
                  "INSERT INTO match_players(match_id,player_id,map,metrics) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM matches WHERE id=? AND update_nonce=?)",
                ).bind(
                  known.id,
                  id,
                  p.map,
                  JSON.stringify(metricCounts(p.observations, id)),
                  known.id,
                  nonce,
                ),
              );
            for (const i of p.identities)
              updates.push(
                env.DB.prepare(
                  "INSERT OR IGNORE INTO identities(esplay_id,steam_id,proof_hash,uploaded_by) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM matches WHERE id=? AND update_nonce=?)",
                ).bind(
                  i.esplay_id,
                  i.steam_id,
                  i.proof_hash,
                  member.id,
                  known.id,
                  nonce,
                ),
              );
            await env.DB.batch(updates);
            const stored = await env.DB.prepare(
              "SELECT update_nonce FROM matches WHERE id=?",
            )
              .bind(known.id)
              .first();
            return stored.update_nonce === nonce
              ? json({ status: "updated", match_hash: known.id })
              : json({ error: "concurrent_analysis_revision" }, 409);
          }
          if (
            revision.geometry_version !== p.geometry_version ||
            revision.analysis_version !== p.analysis_version
          )
            return json({ error: "analysis_revision_conflict" }, 409);
          const updates = p.identities.map((i) =>
            env.DB.prepare(
              "INSERT OR IGNORE INTO identities(esplay_id,steam_id,proof_hash,uploaded_by) VALUES(?,?,?,?)",
            ).bind(i.esplay_id, i.steam_id, i.proof_hash, member.id),
          );
          if (p.provider_id)
            updates.push(
              env.DB.prepare(
                "UPDATE matches SET provider_id=COALESCE(provider_id,?),played_at=COALESCE(played_at,?) WHERE id=?",
              ).bind(p.provider_id, p.played_at, known.id),
            );
          if (updates.length) await env.DB.batch(updates);
          return json({ status: "duplicate", match_hash: known.id });
        }
        const queries = [
          env.DB.prepare(
            "INSERT OR IGNORE INTO matches(id,provider_id,analysis_version,map,played_at,geometry_version,observations,uploaded_by,restricted,analysis_revision) VALUES(?,?,?,?,?,?,?,?,?,?)",
          ).bind(
            p.match_hash,
            p.provider_id,
            1,
            p.map,
            p.played_at,
            p.geometry_version,
            JSON.stringify(p.observations),
            member.id,
            restricted ? 1 : 0,
            p.analysis_revision,
          ),
        ];
        for (const id of p.players)
          queries.push(
            env.DB.prepare(
              "INSERT OR IGNORE INTO match_players(match_id,player_id,map,metrics) VALUES(?,?,?,?)",
            ).bind(
              p.match_hash,
              id,
              p.map,
              JSON.stringify(metricCounts(p.observations, id)),
            ),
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
