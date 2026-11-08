import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { administrationSql } from "./admin.mjs";
import worker, { digest, validatePacket } from "./worker.mjs";
import { compactProfile, metricCounts } from "./profiles.mjs";

test("en kartmatch ger en avgränsad rapport utan att sänka gränsen för spelmönster", () => {
  const p = packet();
  const match = {
    provider_id: "HqNMKdNpvGHh",
    played_at: p.played_at,
    created_at: "2026-11-08 10:00:00",
    metrics: JSON.stringify(metricCounts(p.observations, "76561198000000001")),
  };
  const report = compactProfile([match], "ct", Date.now(), false, "Mirage");
  assert.equal(report.status, "single_match");
  assert.match(report.text, /Senaste Mirage-matchen i underlaget/);
  assert.equal(report.matches, 1);
  assert.ok(report.metrics.every((m) => !m.sufficient));
  assert.match(report.notice, /inget fastställt spelmönster/);
  const old = {
    ...match,
    provider_id: "HpRFnHfVjCBQ",
    played_at: "2026-01-01T10:00:00Z",
  };
  assert.equal(
    compactProfile([old, match], "ct").latest_match.source_id,
    match.provider_id,
  );
  assert.equal(
    compactProfile([{ ...match, played_at: null }], "ct").latest_match.scope,
    "latest_analyzed_match",
  );
});

test("käll-ID återanvänder analys före nedladdning och tillåter endast bidragsgivare", async () => {
  const { db, env } = await fixture();
  const p = packet();
  p.provider_id = "HqNMKdNpvGHh";
  assert.equal(
    (await worker.fetch(req("/v1/contributions", p), env)).status,
    201,
  );
  const response = await worker.fetch(req("/v1/sources/" + p.provider_id), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.match_hash, p.match_hash);
  assert.equal(data.provider_id, p.provider_id);
  assert.equal(
    (
      await worker.fetch(
        req("/v1/sources/" + p.provider_id, null, "synthetic-reader-token"),
        env,
      )
    ).status,
    403,
  );
  assert.equal((await worker.fetch(req("/v1/sources/bad"), env)).status, 400);
  assert.equal(
    (await worker.fetch(req("/v1/sources/HpRFnHfVjCBQ"), env)).status,
    404,
  );
  db.close();
});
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
  db.exec(
    await readFile(
      new URL("./migrations/0002_metric_counts.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    await readFile(
      new URL("./migrations/0003_player_privacy.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    await readFile(
      new URL("./migrations/0004_analysis_revisions.sql", import.meta.url),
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
    played_at: new Date().toISOString(),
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
      "synthetic-writer-token",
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
        req("/v1/matches/" + "a".repeat(64), null, "synthetic-writer-token"),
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

test("90 dagars retention gäller även om en bidragsgivares matchdatum ligger i framtiden", async () => {
  const { db, env } = await fixture();
  await worker.fetch(req("/v1/contributions", packet()), env);
  db.prepare(
    "UPDATE matches SET played_at='2099-01-01T00:00:00Z',created_at='2020-01-01T00:00:00Z'",
  ).run();
  await worker.scheduled({}, env);
  assert.equal(db.prepare("SELECT count(*) n FROM matches").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM identities").get().n, 0);
  db.close();
});

test("molnläsning ger kart- och sidspecifik scouting utan lokal parser", async () => {
  const { db, env } = await fixture();
  for (let i = 0; i < 3; i++) {
    const p = packet();
    p.match_hash = String(i + 1).repeat(64);
    p.provider_id = "synthetic-" + i;
    p.observations = Array.from({ length: 10 }, (_, j) => ({
      ...p.observations[0],
      round: j + 1,
    }));
    assert.equal(
      (await worker.fetch(req("/v1/contributions", p), env)).status,
      201,
    );
  }
  const data = await (
    await worker.fetch(
      req(
        "/v1/scouting?ids=esplay:123,esplay:456&map=de_mirage&side=ct",
        null,
        "synthetic-reader-token",
      ),
      env,
    )
  ).json();
  assert.equal(data.profiles["esplay:123"].status, "ready");
  assert.equal(data.profiles["esplay:123"].metrics[0].denominator, 30);
  assert.equal(data.profiles["esplay:123"].matches, 3);
  assert.equal(data.profiles["esplay:456"].reason, "identity_unlinked");
  const t = await (
    await worker.fetch(
      req("/v1/scouting?ids=esplay:123&map=de_mirage&side=t"),
      env,
    )
  ).json();
  assert.equal(t.profiles["esplay:123"].status, "insufficient");
  assert.equal(t.profiles["esplay:123"].tags.length, 0);
  db.close();
});

test("molnets kartregister behåller Esplays kart-ID för lobbyidentifiering", async () => {
  const { db, env } = await fixture();
  const response = await worker.fetch(
    req("/v1/maps", null, "synthetic-reader-token"),
    env,
  );
  assert.equal(response.status, 200);
  const maps = await response.json();
  const source = JSON.parse(
    await readFile(
      new URL("../backend/map-data.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(Object.keys(maps).length, Object.keys(source).length);
  assert.equal(maps.de_mirage.esplay_id, 5);
  for (const [key, value] of Object.entries(source)) {
    assert.equal(maps[key].esplay_id, value.esplay_id);
    assert.equal(typeof maps[key].esplay_id, "number");
  }
  db.close();
});

test("begränsning av anrop sker före databasanrop", async () => {
  const { db, env } = await fixture();
  const response = await worker.fetch(req("/v1/maps"), {
    ...env,
    INGRESS_LIMIT: { limit: async () => ({ success: false }) },
  });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  db.close();
});

test("molndashboardens spelarlista kräver medlemsåtkomst och följer retention", async () => {
  const { db, env } = await fixture();
  await worker.fetch(req("/v1/contributions", packet()), env);
  assert.equal(
    (await worker.fetch(new Request("https://scout.test/v1/players"), env))
      .status,
    401,
  );
  const result = await worker.fetch(
    req("/v1/players", null, "synthetic-reader-token"),
    env,
  );
  const body = await result.json();
  assert.equal(body.players.length, 1);
  assert.equal(body.players[0].id, packet().observations[0].player_id);
  assert.deepEqual(body.players[0].maps, ["de_mirage"]);
  assert.equal(body.next_cursor, null);
  assert.equal(
    (
      await worker.fetch(
        req("/v1/players?cursor=bad", null, "synthetic-reader-token"),
        env,
      )
    ).status,
    400,
  );
  db.exec("UPDATE matches SET created_at=datetime('now','-91 days')");
  assert.equal(
    (
      await (
        await worker.fetch(
          req("/v1/players", null, "synthetic-reader-token"),
          env,
        )
      ).json()
    ).players.length,
    0,
  );
  db.close();
});

test("radering tar bort spelarens uppgifter och hindrar återimport", async () => {
  const { db, env } = await fixture();
  const p = packet();
  await worker.fetch(req("/v1/contributions", p), env);
  db.exec(administrationSql("erase-player", p.observations[0].player_id));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM identities").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM matches").get().n, 0);
  const r = await worker.fetch(req("/v1/contributions", p), env);
  assert.equal((await r.json()).status, "excluded");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM matches").get().n, 0);
  db.close();
});

test("ändrad geometri blir en tydlig revisionskonflikt", async () => {
  const { db, env } = await fixture();
  await worker.fetch(req("/v1/contributions", packet()), env);
  const p = packet();
  p.geometry_version = "d".repeat(64);
  assert.equal(
    (await worker.fetch(req("/v1/contributions", p), env)).status,
    409,
  );
  db.close();
});

test("radering bevarar andra spelares uppgifter men spärrar fullständig återanvändning", async () => {
  const { db, env } = await fixture();
  const p = packet();
  const second = "76561198000000002";
  p.observations.push({ ...p.observations[0], player_id: second });
  await worker.fetch(req("/v1/contributions", p), env);
  db.exec(administrationSql("erase-player", p.observations[0].player_id));
  const row = db.prepare("SELECT observations FROM matches").get();
  assert.equal(JSON.parse(row.observations).length, 1);
  assert.equal(JSON.parse(row.observations)[0].player_id, second);
  const result = await (
    await worker.fetch(req("/v1/matches/" + p.match_hash), env)
  ).json();
  assert.equal(result.reusable, false);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM match_players").get().n, 1);
  db.close();
});

test("återkallad läsåtkomst nekas även om medlemmen funnits tidigare", async () => {
  const { db, env } = await fixture();
  assert.equal(
    (await worker.fetch(req("/v1/maps", null, "synthetic-reader-token"), env))
      .status,
    200,
  );
  db.exec(administrationSql("revoke-member", "b"));
  assert.equal(
    (await worker.fetch(req("/v1/maps", null, "synthetic-reader-token"), env))
      .status,
    401,
  );
  db.close();
});

test("nyare analys ersätter mått atomiskt utan ny match eller förlängd retention", async () => {
  const { db, env } = await fixture();
  const p = packet();
  await worker.fetch(req("/v1/contributions", p), env);
  db.prepare("UPDATE matches SET created_at='2026-11-01T00:00:00Z'").run();
  const newer = structuredClone(p);
  newer.analysis_revision = 2;
  newer.geometry_version = "d".repeat(64);
  newer.observations[0].value = "Nytt verifierat område";
  const response = await worker.fetch(req("/v1/contributions", newer), env);
  assert.equal((await response.json()).status, "updated");
  const row = db.prepare("SELECT * FROM matches").get();
  assert.equal(row.analysis_revision, 2);
  assert.equal(row.created_at, "2026-11-01T00:00:00Z");
  assert.equal(JSON.parse(row.observations)[0].value, "Nytt verifierat område");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM matches").get().n, 1);
  assert.equal(
    (await worker.fetch(req("/v1/contributions", p), env)).status,
    409,
  );
  assert.equal(db.prepare("SELECT COUNT(*) n FROM match_players").get().n, 1);
  db.close();
});

test("läsmedlemmar får kompakta profiler men inte observationspaket", async () => {
  const { db, env } = await fixture();
  await worker.fetch(req("/v1/contributions", packet()), env);
  assert.equal(
    (
      await worker.fetch(
        req("/v1/matches/" + "a".repeat(64), null, "synthetic-reader-token"),
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await worker.fetch(
        req(
          "/v1/observations?player_id=76561198000000001&map=de_mirage",
          null,
          "synthetic-reader-token",
        ),
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await worker.fetch(
        req(
          "/v1/scouting?ids=esplay:123&map=de_mirage&side=ct",
          null,
          "synthetic-reader-token",
        ),
        env,
      )
    ).status,
    200,
  );
  db.close();
});

test("publika dokument behåller kanonisk sökväg och stöder HEAD utan token", async () => {
  const seen = [];
  const env = {
    ASSETS: {
      fetch: async (request) => {
        seen.push([request.method, new URL(request.url).pathname]);
        return new Response(request.method === "HEAD" ? null : "Policy", {
          headers: { "Content-Type": "text/html" },
        });
      },
    },
  };
  for (const [path, method] of [
    ["/", "GET"],
    ["/privacy", "GET"],
    ["/privacy", "HEAD"],
  ]) {
    const r = await worker.fetch(
      new Request("https://synthetic.example" + path, { method }),
      env,
    );
    assert.equal(r.status, 200);
  }
  assert.deepEqual(seen, [
    ["GET", "/"],
    ["GET", "/privacy"],
    ["HEAD", "/privacy"],
  ]);
});
