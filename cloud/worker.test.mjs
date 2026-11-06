import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import worker, { digest, validatePacket } from "./worker.mjs";
function adapter(db) {
  return {
    prepare(sql) {
      return {
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async first() {
          return db.prepare(sql).get(...this.args) || null;
        },
        async all() {
          return { results: db.prepare(sql).all(...this.args) };
        },
        async run() {
          return db.prepare(sql).run(...this.args);
        },
      };
    },
    async batch(queries) {
      db.exec("BEGIN");
      try {
        const r = [];
        for (const q of queries) r.push(await q.run());
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
async function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    await readFile(
      new URL("./migrations/0001_shared.sql", import.meta.url),
      "utf8",
    ),
  );
  for (const [id, token, write] of [
    ["a", "synthetic-writer-token", 1],
    ["b", "synthetic-reader-token", 0],
  ])
    db.prepare(
      "INSERT INTO members(id,token_hash,can_write) VALUES(?,?,?)",
    ).run(id, await digest(token), write);
  return {
    db,
    env: {
      DB: adapter(db),
      SHARING_ALLOWED: "true",
      APPROVAL_REFERENCE: "synthetic-approved-source",
    },
  };
}
function packet() {
  return {
    match_hash: "a".repeat(64),
    provider_id: "Synthetic123",
    analysis_version: 1,
    map: "de_mirage",
    geometry_version: "b".repeat(64),
    played_at: "2026-11-06T12:00:00Z",
    observations: [
      {
        player_id: "76561198000000001",
        round: 1,
        side: "ct",
        metric: "position_20s",
        value: "Syntetiskt område",
        x: 10,
        y: 20,
        z: 30,
      },
    ],
    identities: [
      {
        esplay_id: "123",
        steam_id: "76561198000000001",
        proof_hash: "c".repeat(64),
      },
    ],
    consent_version: "scout-share-v1",
    rights_reference: "synthetic-approved-source",
  };
}
const req = (path, body, token = "synthetic-writer-token") =>
  new Request("https://synthetic.example" + path, {
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
test("två användare delar en deduplicerad analys och verifierad identitetskoppling", async () => {
  const { db, env } = await fixture();
  assert.equal(
    (await worker.fetch(req("/v1/contributions", packet()), env)).status,
    201,
  );
  assert.equal(
    (await worker.fetch(req("/v1/contributions", packet()), env)).status,
    200,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM matches").get().n, 1);
  const r = await worker.fetch(
    req(
      "/v1/observations?player_id=76561198000000001&map=de_mirage",
      null,
      "synthetic-reader-token",
    ),
    env,
  );
  assert.equal((await r.json()).matches.length, 1);
  const ids = await (
    await worker.fetch(
      req("/v1/identities?ids=123", null, "synthetic-reader-token"),
      env,
    )
  ).json();
  assert.equal(ids.identities[0].steam_id, "76561198000000001");
  assert.equal(
    (
      await worker.fetch(
        req("/v1/matches/" + "a".repeat(64), null, "synthetic-reader-token"),
        env,
      )
    ).status,
    200,
  );
  db.close();
});
test("samtycke, källrättigheter och skrivrätt krävs före bidrag", async () => {
  const { db, env } = await fixture();
  assert.equal(
    (
      await worker.fetch(
        req("/v1/contributions", packet(), "synthetic-reader-token"),
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await worker.fetch(req("/v1/contributions", packet()), {
        ...env,
        SHARING_ALLOWED: "false",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await worker.fetch(
        req("/v1/contributions", { ...packet(), consent_version: "" }),
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await worker.fetch(
        new Request("https://synthetic.example/v1/identities?ids=123"),
        env,
      )
    ).status,
    401,
  );
  db.close();
});
test("kartor blandas aldrig och råa extrafält vidarebefordras inte", async () => {
  const { db, env } = await fixture();
  const p = packet();
  p.raw_demo = "synthetic-not-real";
  p.observations[0].username = "synthetic-name";
  const clean = validatePacket(p);
  assert.equal(clean.raw_demo, undefined);
  assert.equal(clean.observations[0].username, undefined);
  await worker.fetch(req("/v1/contributions", p), env);
  const r = await (
    await worker.fetch(
      req("/v1/observations?player_id=76561198000000001&map=de_nuke"),
      env,
    )
  ).json();
  assert.equal(r.matches.length, 0);
  assert.throws(() =>
    validatePacket({
      ...p,
      observations: [p.observations[0], p.observations[0]],
    }),
  );
  db.close();
});
test("felaktiga koordinater och identitetskonflikter avvisas", async () => {
  const { db, env } = await fixture();
  await worker.fetch(req("/v1/contributions", packet()), env);
  const p = packet();
  p.match_hash = "d".repeat(64);
  p.identities[0].steam_id = "76561198000000002";
  p.observations[0].player_id = "76561198000000002";
  assert.equal(
    (await worker.fetch(req("/v1/contributions", p), env)).status,
    409,
  );
  assert.throws(() =>
    validatePacket({
      ...packet(),
      observations: [{ ...packet().observations[0], x: NaN }],
    }),
  );
  db.close();
});

test("ett senare verifierat match-ID kompletterar deduplicering utan en ny analys", async () => {
  const { db, env } = await fixture();
  const p = packet();
  p.provider_id = null;
  await worker.fetch(req("/v1/contributions", p), env);
  await worker.fetch(req("/v1/contributions", packet()), env);
  assert.equal(
    db.prepare("SELECT provider_id FROM matches").get().provider_id,
    "Synthetic123",
  );
  assert.equal(db.prepare("SELECT count(*) n FROM matches").get().n, 1);
  db.close();
});

test('90 dagars retention gäller även om en bidragsgivares matchdatum ligger i framtiden',async()=>{const {db,env}=await fixture();await worker.fetch(req('/v1/contributions',packet()),env);db.prepare("UPDATE matches SET played_at='2099-01-01T00:00:00Z',created_at='2020-01-01T00:00:00Z'").run();await worker.scheduled({},env);assert.equal(db.prepare('SELECT count(*) n FROM matches').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM identities').get().n,0);db.close();});
