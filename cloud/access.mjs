import { readSmallBody } from "./central-analysis.mjs";

export async function redeemAccess(request, env, digest) {
  if (new URL(request.url).pathname !== "/v1/access/redeem") return null;
  const reply = (data, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  if (env.INVITES_ENABLED !== "true")
    return reply({ error: "activation_unavailable" }, 503);
  if (request.method !== "POST")
    return reply({ error: "method_not_allowed" }, 405);
  let data;
  try {
    data = await readSmallBody(request);
  } catch {
    return reply({ error: "invalid_code" }, 400);
  }
  const code =
    typeof data?.code === "string"
      ? data.code.replace(/[-\s]/g, "").toUpperCase()
      : "";
  if (!/^[A-F0-9]{32}$/.test(code))
    return reply({ error: "invalid_code" }, 400);
  // Client-generated random nonce allows an installation to recover a lost response
  // without allowing another installation to consume the same invitation.
  if (!/^[A-Za-z0-9_-]{43}$/.test(data.nonce || ""))
    return reply({ error: "invalid_nonce" }, 400);
  const codeHash = await digest(code),
    now = Math.floor(Date.now() / 1000);
  const memberId =
    "invite-" + (await digest(code + ":" + data.nonce)).slice(0, 40);
  // Derive a repeatable token with a secret held by this installation, never by
  // JavaScript on Esplay. D1 stores only its SHA-256 digest.
  const token = await digest(data.nonce + ":scout-access:" + code);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO members(id,token_hash,can_write)
      SELECT ?,?,0 FROM access_invites WHERE code_hash=? AND expires_at>=? AND used_by IS NULL`,
    ).bind(memberId, await digest(token), codeHash, now),
    env.DB.prepare(
      `UPDATE access_invites SET used_by=? WHERE code_hash=? AND used_by IS NULL
      AND expires_at>=? AND EXISTS(SELECT 1 FROM members WHERE id=?)`,
    ).bind(memberId, codeHash, now, memberId),
  ]);
  const allowed = await env.DB.prepare(
    `SELECT m.id FROM access_invites i JOIN members m ON m.id=i.used_by
    WHERE i.code_hash=? AND i.used_by=? AND m.revoked=0`,
  )
    .bind(codeHash, memberId)
    .first();
  if (!allowed) return reply({ error: "invalid_or_used_code" }, 403);
  return reply({ scope: "read", token });
}
