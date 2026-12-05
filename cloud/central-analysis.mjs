// Durable coordination only. Python performs native parsing outside Workers.
const consentVersion = "scout-central-v1";
const matchPattern = /^[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}$/;
const encoder = new TextEncoder();
function sourceDate(mid) {
  const alphabet = "bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW";
  let value = 0n;
  for (const char of mid) value = value * 32n + BigInt(alphabet.indexOf(char));
  return Number((value >> 13n) + 1700000000000000n) / 1000;
}
const response = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const publicJob = (r) => ({
  match_id: r.match_id,
  map: r.map,
  status: r.status,
  reason: r.reason,
});
export async function encryptedLink(env, value, context, decrypt = false) {
  if (!/^[a-f0-9]{64}$/.test(env.DEMO_LINK_KEY || ""))
    throw Error("missing_key");
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(env.DEMO_LINK_KEY.match(/../g), (n) => parseInt(n, 16)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  const aad = encoder.encode(context);
  if (decrypt) {
    const bytes = Uint8Array.from(atob(value), (s) => s.charCodeAt(0));
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: aad },
        key,
        bytes.slice(12),
      ),
    );
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      key,
      encoder.encode(value),
    ),
  );
  return btoa(String.fromCharCode(...iv, ...encrypted));
}
export async function readSmallBody(request) {
  // Do not buffer arbitrary uploads in a Worker. Demo bytes never use this API.
  const reader = request.body?.getReader();
  if (!reader) throw Error("missing_body");
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > 24576) {
        await reader.cancel();
        throw Error("body_too_large");
      }
      parts.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function centralAnalysis(request, env, member, digest, mapKeys) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/v1/analysis/")) return null;
  const now = Math.floor(Date.now() / 1000);
  const enabled =
    env.CENTRAL_ANALYSIS_ENABLED === "true" &&
    /^[a-f0-9]{64}$/.test(env.DEMO_LINK_KEY || "") &&
    !!env.ANALYZER_MEMBER_ID &&
    !!env.DEMO_DOWNLOAD_HOSTS &&
    env.SHARING_ALLOWED === "true" &&
    !!env.APPROVAL_REFERENCE;
  const internal = path.includes("/worker/");
  if (internal && (!member.can_write || member.id !== env.ANALYZER_MEMBER_ID))
    return response({ error: "analyzer_access_required" }, 403);
  const workerHealth =
    internal &&
    request.method === "POST" &&
    (path.endsWith("/worker/claim") || path.endsWith("/worker/heartbeat"));
  if (workerHealth) {
    try {
      await readSmallBody(request);
    } catch {
      return response({ error: "invalid_body" }, 400);
    }
    await env.DB.prepare(
      `INSERT INTO analysis_service(id,last_seen) VALUES(1,?)
      ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen`,
    )
      .bind(now)
      .run();
    // Provisioned workers may stay connected while the operator's kill switch is
    // off. This never grants a job or decrypts a source until readiness is complete.
    if (!enabled || path.endsWith("/worker/heartbeat"))
      return response(
        path.endsWith("/worker/claim") ? { job: null, enabled } : { ok: true },
      );
  }
  if (!enabled)
    return path.endsWith("/capabilities")
      ? response({ available: false, consent_version: consentVersion })
      : response({ error: "central_analysis_unavailable" }, 503);
  // Never expose source links, owners, submitted player IDs or lease hashes.
  await env.DB.prepare(
    `UPDATE analysis_jobs SET status='failed', reason='lease_expired',
    source_cipher=NULL, lease_hash=NULL, slot=NULL, updated_at=?
    WHERE slot=1 AND expires_at<?`,
  )
    .bind(now, now)
    .run();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM analysis_requests WHERE created_at<?").bind(
      now - 172800,
    ),
    env.DB.prepare(
      "DELETE FROM analysis_jobs WHERE slot IS NULL AND updated_at<?",
    ).bind(now - 86400),
  ]);
  if (path.endsWith("/worker/claim") && request.method === "POST") {
    const row = await env.DB.prepare(
      "SELECT * FROM analysis_jobs WHERE status='queued' AND slot=1",
    ).first();
    if (!row) return response({ job: null });
    const lease = crypto.randomUUID();
    const leaseHash = await digest(lease);
    // Decode before deleting the only encrypted copy, and atomically claim once.
    const url = await encryptedLink(
      env,
      row.source_cipher,
      row.match_id + ":" + row.map,
      true,
    );
    const claimed = await env.DB.prepare(
      `UPDATE analysis_jobs SET status='running',
      lease_hash=?, source_cipher=NULL, expires_at=?, updated_at=?
      WHERE match_id=? AND status='queued' AND expires_at>=? RETURNING match_id`,
    )
      .bind(leaseHash, now + 900, now, row.match_id, now)
      .first();
    return response({
      job: claimed
        ? {
            match_id: row.match_id,
            map: row.map,
            players: JSON.parse(row.players),
            url,
            lease,
          }
        : null,
    });
  }
  const service = await env.DB.prepare(
    "SELECT last_seen FROM analysis_service WHERE id=1",
  ).first();
  // A running job remains valid while its worker parses; heartbeat renews readiness.
  const available = !!service && now - service.last_seen < 60;
  if (path.endsWith("/capabilities") && request.method === "GET")
    return response({ available, consent_version: consentVersion });
  if (path.endsWith("/status") && request.method === "GET") {
    const rows = (
      await env.DB.prepare(
        "SELECT match_id,map,status,reason FROM analysis_jobs ORDER BY updated_at DESC LIMIT 100",
      ).all()
    ).results;
    return response({
      jobs: rows.map(publicJob),
      options: { paused: false },
      central: true,
      available,
    });
  }
  if (request.method !== "POST") return response({ error: "not_found" }, 404);
  let data;
  try {
    data = await readSmallBody(request);
  } catch {
    return response({ error: "invalid_body" }, 400);
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    return response({ error: "invalid_body" }, 400);
  if (!matchPattern.test(data.match_id))
    return response({ error: "invalid_match" }, 400);
  let row = await env.DB.prepare("SELECT * FROM analysis_jobs WHERE match_id=?")
    .bind(data.match_id)
    .first();
  if (internal) {
    if (
      !row ||
      row.status !== "running" ||
      row.expires_at < now ||
      typeof data.lease !== "string" ||
      (await digest(data.lease)) !== row.lease_hash
    )
      return response({ error: "stale_worker_lease" }, 409);
    if (path.endsWith("/worker/check")) return response({ ok: true });
    if (path.endsWith("/worker/finish")) {
      const complete = await env.DB.prepare(
        `SELECT id FROM matches WHERE provider_id=? AND map=?
        AND julianday(created_at)>=julianday('now','-90 days')`,
      )
        .bind(row.match_id, row.map)
        .first();
      const success = data.success === true && !!complete;
      await env.DB.prepare(
        `UPDATE analysis_jobs SET status=?,reason=?,slot=NULL,lease_hash=NULL,
        source_cipher=NULL,updated_at=? WHERE match_id=? AND lease_hash=?`,
      )
        .bind(
          success ? "complete" : "failed",
          success ? null : "analysis_failed",
          now,
          row.match_id,
          row.lease_hash,
        )
        .run();
      return response({ ok: true });
    }
    return response({ error: "not_found" }, 404);
  }
  if (path.endsWith("/prepare")) {
    if (!available)
      return response({ error: "central_analysis_unavailable" }, 503);
    if (data.consent_version !== consentVersion)
      return response({ error: "consent_required" }, 403);
    const played = sourceDate(data.match_id);
    if (played > now * 1000 + 86400000 || played < now * 1000 - 90 * 86400000)
      return response({ error: "match_outside_retention" }, 400);
    const players = [
      ...new Set((data.links || []).map((i) => i.player_id)),
    ].sort();
    if (
      !mapKeys.has(data.map) ||
      !players.length ||
      players.length > 5 ||
      players.some((p) => typeof p !== "string" || !/^\d{17}$/.test(p))
    )
      return response({ error: "invalid_players_or_map" }, 400);
    const excluded = await env.DB.prepare(
      `SELECT player_id FROM excluded_players WHERE player_id IN (${players.map(() => "?").join(",")}) LIMIT 1`,
    )
      .bind(...players)
      .first();
    if (excluded)
      return response(
        { error: "analysis_unavailable_for_requested_players" },
        403,
      );
    const existing = await env.DB.prepare(
      `SELECT m.id FROM matches m WHERE provider_id=? AND map=?
      AND analysis_version=1 AND julianday(created_at)>=julianday('now','-90 days')
      AND (played_at IS NULL OR julianday(played_at)>=julianday('now','-90 days'))
      AND (SELECT COUNT(*) FROM match_players p WHERE p.match_id=m.id AND p.player_id IN (${players.map(() => "?").join(",")}))=?`,
    )
      .bind(data.match_id, data.map, ...players, players.length)
      .first();
    if (existing) {
      // Keep a non-sensitive status row so the team's subsequent polling sees reuse.
      if (!row)
        await env.DB.prepare(
          `INSERT OR IGNORE INTO analysis_jobs
        (match_id,map,players,requested_by,status,expires_at,created_at,updated_at)
        VALUES(?,?,?,?,'complete',?,?,?)`,
        )
          .bind(data.match_id, data.map, "[]", member.id, now, now, now)
          .run();
      else if (row.slot === null)
        await env.DB.prepare(
          "UPDATE analysis_jobs SET status='complete',reason=NULL,updated_at=? WHERE match_id=? AND slot IS NULL",
        )
          .bind(now, row.match_id)
          .run();
      return response({ match_id: data.match_id, status: "complete" });
    }
    if (row && row.map !== data.map)
      return response({ error: "map_conflict" }, 409);
    if (row?.slot === 1)
      return response({ match_id: data.match_id, status: "waiting_turn" });
    const count = await env.DB.prepare(
      `SELECT COUNT(*) total,
      SUM(CASE WHEN member_id=? THEN 1 ELSE 0 END) personal FROM analysis_requests WHERE created_at>=?`,
    )
      .bind(member.id, now - 86400)
      .first();
    if (count.total >= 100 || count.personal >= 10)
      return response({ error: "analysis_quota_reached" }, 429);
    const lease = crypto.randomUUID(),
      leaseHash = await digest(lease);
    // The unique slot and conditional update serialize reservations across tabs/users.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO analysis_jobs
        (match_id,map,players,requested_by,status,expires_at,created_at,updated_at)
        SELECT ?,?,?,?,'failed',?,?,? WHERE NOT EXISTS(SELECT 1 FROM analysis_jobs WHERE slot=1)`,
      ).bind(
        data.match_id,
        data.map,
        JSON.stringify(players),
        member.id,
        now,
        now,
        now,
      ),
      env.DB.prepare(
        `UPDATE analysis_jobs SET status='awaiting_link',players=?,requested_by=?,
        slot=1,lease_hash=?,source_cipher=NULL,expires_at=?,updated_at=?,reason=NULL
        WHERE match_id=? AND map=? AND slot IS NULL
        AND NOT EXISTS(SELECT 1 FROM analysis_jobs WHERE slot=1)
        AND (SELECT COUNT(*) FROM analysis_requests WHERE created_at>=?)<100
        AND (SELECT COUNT(*) FROM analysis_requests WHERE member_id=? AND created_at>=?)<10`,
      ).bind(
        JSON.stringify(players),
        member.id,
        leaseHash,
        now + 90,
        now,
        data.match_id,
        data.map,
        now - 86400,
        member.id,
        now - 86400,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO analysis_requests(id,member_id,created_at)
        SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM analysis_jobs WHERE match_id=? AND lease_hash=?)`,
      ).bind(leaseHash, member.id, now, data.match_id, leaseHash),
    ]);
    row = await env.DB.prepare("SELECT * FROM analysis_jobs WHERE match_id=?")
      .bind(data.match_id)
      .first();
    return response(
      row?.lease_hash === leaseHash
        ? { ...publicJob(row), lease }
        : { match_id: data.match_id, status: "waiting_turn" },
    );
  }
  if (
    !row ||
    row.requested_by !== member.id ||
    row.status !== "awaiting_link" ||
    typeof data.lease !== "string" ||
    (await digest(data.lease)) !== row.lease_hash
  )
    return response({ error: "invalid_reservation" }, 409);
  if (path.endsWith("/release")) {
    await env.DB.prepare(
      `UPDATE analysis_jobs SET status='failed', reason='request_stopped',
      slot=NULL,lease_hash=NULL,source_cipher=NULL,updated_at=? WHERE match_id=? AND lease_hash=?`,
    )
      .bind(now, row.match_id, row.lease_hash)
      .run();
    return response({ released: true });
  }
  if (path.endsWith("/download")) {
    // SSRF/DNS/redirect checks are repeated by the downloader, including IP pinning.
    let url;
    try {
      url = new URL(data.url);
      if (
        data.url.length > 8192 ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.hash ||
        url.port ||
        /^[\d.[\]:]+$/.test(url.hostname)
      )
        throw Error();
      if (
        !env.DEMO_DOWNLOAD_HOSTS.split(",")
          .map((s) => s.trim().toLowerCase())
          .includes(url.hostname)
      )
        throw Error();
    } catch {
      return response({ error: "invalid_download_url" }, 400);
    }
    const cipher = await encryptedLink(
      env,
      data.url,
      row.match_id + ":" + row.map,
    );
    const updated = await env.DB.prepare(
      `UPDATE analysis_jobs SET status='queued',source_cipher=?,
      expires_at=?,updated_at=? WHERE match_id=? AND status='awaiting_link' AND lease_hash=? AND expires_at>=?
      RETURNING match_id,map,status,reason`,
    )
      .bind(cipher, now + 90, now, row.match_id, row.lease_hash, now)
      .first();
    return updated
      ? response(publicJob(updated), 202)
      : response({ error: "reservation_expired" }, 409);
  }
  return response({ error: "not_found" }, 404);
}
