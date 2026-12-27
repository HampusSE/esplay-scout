import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { administrationSql } from "./admin.mjs";
import worker, { digest, validatePacket } from "./worker.mjs";
import { compactProfile, metricCounts } from "./profiles.mjs";
import { encryptedLink } from "./central-analysis.mjs";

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
  for (const file of ["0005_central_analysis.sql", "0006_access_invites.sql"])
    db.exec(
      await readFile(new URL("./migrations/" + file, import.meta.url), "utf8"),
    );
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

test("startsidan länkar direkt till Scout och kräver ingen inbjudan", async () => {
  const html = await readFile(new URL("./public/index.html", import.meta.url), "utf8");
  assert.match(html, /<title>Scout för Esplay/);
  const xml = await readFile(new URL("./public/sitemap.xml", import.meta.url), "utf8");
  assert.deepEqual(xml.match(/<loc>[^<]+<\/loc>/g), [
    "<loc>https://esplay-scout-shared.seeberghampus.workers.dev/</loc>",
  ]);
  assert.ok(html.includes('href="https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef?hl=sv"'));
  assert.ok(html.includes('rel="canonical" href="https://esplay-scout-shared.seeberghampus.workers.dev/"'));
  assert.doesNotMatch(html, /noindex|<script|begränsad pilot/i);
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
    ["/sitemap.xml", "GET"],
    ["/sitemap.xml", "HEAD"],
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
    ["GET", "/sitemap.xml"],
    ["HEAD", "/sitemap.xml"],
  ]);
});

function currentProviderId() {
  const alphabet = "bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW";
  let value = (BigInt(Date.now()) * 1000n - 1700000000000000n) << 13n;
  let id = "";
  while (value > 0n) {
    id = alphabet[Number(value % 32n)] + id;
    value /= 32n;
  }
  return id.padStart(12, "b");
}
const centralSource = {
  match_id: currentProviderId(),
  map: "de_mirage",
  links: [{ player_id: "76561198000000001" }],
  consent_version: "scout-central-v1",
};
async function centralFixture() {
  const f = await fixture();
  Object.assign(f.env, {
    CENTRAL_ANALYSIS_ENABLED: "true",
    DEMO_LINK_KEY: "01".repeat(32),
    ANALYZER_MEMBER_ID: "a",
    DEMO_DOWNLOAD_HOSTS: "demo.example",
    INVITES_ENABLED: "true",
  });
  await worker.fetch(req("/v1/analysis/worker/claim", {}), f.env);
  return f;
}
const readerReq = (path, body) =>
  req("/v1/analysis/" + path, body, "synthetic-reader-token");

test("central analys kräver opt-in, ansluten arbetare och aktiverad drift", async () => {
  const { db, env } = await fixture();
  assert.equal(
    (await (await worker.fetch(readerReq("capabilities"), env)).json())
      .available,
    false,
  );
  assert.equal(
    (await worker.fetch(readerReq("prepare", centralSource), env)).status,
    503,
  );
  Object.assign(env, {
    CENTRAL_ANALYSIS_ENABLED: "true",
    DEMO_LINK_KEY: "01".repeat(32),
    ANALYZER_MEMBER_ID: "a",
    DEMO_DOWNLOAD_HOSTS: "demo.example",
  });
  assert.equal(
    (await worker.fetch(readerReq("prepare", centralSource), env)).status,
    503,
  );
  await worker.fetch(req("/v1/analysis/worker/claim", {}), env);
  assert.equal(
    (
      await worker.fetch(
        readerReq("prepare", { ...centralSource, consent_version: null }),
        env,
      )
    ).status,
    403,
  );
  assert.equal(db.prepare("SELECT COUNT(*) n FROM analysis_jobs").get().n, 0);
  db.close();
});

test("två medlemmar får en central reservation och länken är krypterad i D1", async () => {
  const { db, env } = await centralFixture();
  const responses = await Promise.all([
    worker.fetch(readerReq("prepare", centralSource), env),
    worker.fetch(req("/v1/analysis/prepare", centralSource), env),
  ]);
  const jobs = await Promise.all(responses.map((r) => r.json()));
  assert.equal(jobs.filter((j) => j.lease).length, 1);
  const winner = jobs.find((j) => j.lease),
    token = jobs[0].lease ? "synthetic-reader-token" : "synthetic-writer-token";
  const url = "https://demo.example/authorized?secret=synthetic-signed-link";
  assert.equal(
    (
      await worker.fetch(
        req(
          "/v1/analysis/download",
          { match_id: centralSource.match_id, lease: winner.lease, url },
          token,
        ),
        env,
      )
    ).status,
    202,
  );
  const stored = db.prepare("SELECT * FROM analysis_jobs").get();
  assert.equal(stored.status, "queued");
  assert.ok(!JSON.stringify(stored).includes("synthetic-signed-link"));
  const status = await (await worker.fetch(readerReq("status"), env)).text();
  assert.ok(
    !/source_cipher|lease|requested_by|synthetic-signed-link/.test(status),
  );
  assert.equal(
    (await worker.fetch(readerReq("worker/claim", {}), env)).status,
    403,
  );
  const claim = await (
    await worker.fetch(req("/v1/analysis/worker/claim", {}), env)
  ).json();
  assert.equal(claim.job.url, url);
  assert.equal(
    db.prepare("SELECT source_cipher FROM analysis_jobs").get().source_cipher,
    null,
  );
  assert.equal(
    (
      await (
        await worker.fetch(req("/v1/analysis/worker/claim", {}), env)
      ).json()
    ).job,
    null,
  );
  assert.equal(
    (
      await worker.fetch(
        req("/v1/analysis/worker/finish", {
          match_id: centralSource.match_id,
          lease: winner.lease,
          success: true,
        }),
        env,
      )
    ).status,
    409,
  );
  await worker.fetch(
    req("/v1/analysis/worker/finish", { ...claim.job, success: false }),
    env,
  );
  assert.equal(
    db.prepare("SELECT status,slot FROM analysis_jobs").get().status,
    "failed",
  );
  assert.equal(db.prepare("SELECT slot FROM analysis_jobs").get().slot, null);
  db.close();
});

test("central länk kan inte användas för en annan match och andra värdar nekas", async () => {
  const { db, env } = await centralFixture();
  const cipher = await encryptedLink(env, "https://demo.example/a", "match-a");
  assert.equal(
    await encryptedLink(env, cipher, "match-a", true),
    "https://demo.example/a",
  );
  await assert.rejects(encryptedLink(env, cipher, "match-b", true));
  const j = await (
    await worker.fetch(readerReq("prepare", centralSource), env)
  ).json();
  for (const url of [
    "https://attacker.example/demo",
    "http://demo.example/demo",
    "https://127.0.0.1/demo",
    "https://user:pass@demo.example/demo",
  ]) {
    assert.equal(
      (await worker.fetch(readerReq("download", { ...j, url }), env)).status,
      400,
    );
  }
  assert.equal(
    db.prepare("SELECT source_cipher FROM analysis_jobs").get().source_cipher,
    null,
  );
  db.close();
});

test("utgångna reservationer frigör kapacitet och gammal arbetare får inte avsluta", async () => {
  const { db, env } = await centralFixture();
  const old = await (
    await worker.fetch(readerReq("prepare", centralSource), env)
  ).json();
  db.exec("UPDATE analysis_jobs SET expires_at=0");
  const current = await (
    await worker.fetch(readerReq("prepare", centralSource), env)
  ).json();
  assert.notEqual(old.lease, current.lease);
  assert.equal(
    (
      await worker.fetch(
        readerReq("download", { ...old, url: "https://demo.example/demo" }),
        env,
      )
    ).status,
    409,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM analysis_requests").get().n,
    2,
  );
  db.exec("UPDATE analysis_jobs SET expires_at=0");
  await worker.scheduled({}, env);
  assert.equal(db.prepare("SELECT slot FROM analysis_jobs").get().slot, null);
  db.close();
});

test("central analys återanvänder delat resultat utan ny nedladdning eller kvot", async () => {
  const { db, env } = await centralFixture();
  const p = { ...packet(), provider_id: centralSource.match_id };
  assert.equal(
    (await worker.fetch(req("/v1/contributions", p), env)).status,
    201,
  );
  const job = await (
    await worker.fetch(readerReq("prepare", centralSource), env)
  ).json();
  assert.equal(job.status, "complete");
  assert.equal(job.lease, undefined);
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM analysis_requests").get().n,
    0,
  );
  assert.equal(
    (await (await worker.fetch(readerReq("status"), env)).json()).jobs[0]
      .status,
    "complete",
  );
  db.close();
});

test("central analys begränsar även upprepade misslyckade försök per medlem", async () => {
  const { db, env } = await centralFixture();
  for (let i = 0; i < 10; i++) {
    const j = await (
      await worker.fetch(readerReq("prepare", centralSource), env)
    ).json();
    assert.ok(j.lease);
    await worker.fetch(readerReq("release", j), env);
  }
  assert.equal(
    (await worker.fetch(readerReq("prepare", centralSource), env)).status,
    429,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM analysis_requests").get().n,
    10,
  );
  db.close();
});

test("aktiveringskod skapar en personlig läsmedlem och kan återhämtas efter tappat svar", async () => {
  const { db, env } = await centralFixture();
  const code = "A1".repeat(16),
    nonce = "n".repeat(43);
  db.prepare(
    "INSERT INTO access_invites(code_hash,expires_at) VALUES(?,?)",
  ).run(await digest(code), Math.floor(Date.now() / 1000) + 60);
  const activate = (n) =>
    worker.fetch(req("/v1/access/redeem", { code, nonce: n }), env);
  const first = await activate(nonce);
  assert.equal(first.status, 200);
  const data = await first.json();
  assert.equal(data.scope, "read");
  assert.equal(
    db
      .prepare("SELECT can_write FROM members WHERE token_hash=?")
      .get(await digest(data.token)).can_write,
    0,
  );
  assert.equal((await (await activate(nonce)).json()).token, data.token);
  assert.equal((await activate("x".repeat(43))).status, 403);
  assert.equal(
    (await worker.fetch(req("/v1/maps", null, data.token), env)).status,
    200,
  );
  assert.equal(
    (await worker.fetch(req("/v1/contributions", packet(), data.token), env))
      .status,
    403,
  );
  db.prepare("UPDATE members SET revoked=1 WHERE token_hash=?").run(
    await digest(data.token),
  );
  assert.equal((await activate(nonce)).status, 403);
  db.close();
});

test("engångskoder konsumeras atomiskt och utgångna koder nekas", async () => {
  const { db, env } = await centralFixture();
  const code = "B2".repeat(16);
  db.prepare(
    "INSERT INTO access_invites(code_hash,expires_at) VALUES(?,?)",
  ).run(await digest(code), Math.floor(Date.now() / 1000) + 60);
  const attempts = await Promise.all(
    ["a", "b"].map((c) =>
      worker.fetch(
        req("/v1/access/redeem", { code, nonce: c.repeat(43) }),
        env,
      ),
    ),
  );
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 403]);
  const old = "C3".repeat(16);
  db.prepare(
    "INSERT INTO access_invites(code_hash,expires_at) VALUES(?,0)",
  ).run(await digest(old));
  assert.equal(
    (
      await worker.fetch(
        req("/v1/access/redeem", { code: old, nonce: "a".repeat(43) }),
        env,
      )
    ).status,
    403,
  );
  db.close();
});

test("betrodd central arbetare publicerar ett resultat som nästa medlem återanvänder", async () => {
  const { db, env } = await centralFixture();
  const j = await (
    await worker.fetch(readerReq("prepare", centralSource), env)
  ).json();
  await worker.fetch(
    readerReq("download", { ...j, url: "https://demo.example/authorized" }),
    env,
  );
  const { job } = await (
    await worker.fetch(req("/v1/analysis/worker/claim", {}), env)
  ).json();
  const p = { ...packet(), provider_id: centralSource.match_id };
  assert.equal(
    (await worker.fetch(req("/v1/contributions", p), env)).status,
    201,
  );
  assert.equal(
    (
      await worker.fetch(
        req("/v1/analysis/worker/finish", {
          match_id: job.match_id,
          lease: job.lease,
          success: true,
        }),
        env,
      )
    ).status,
    200,
  );
  assert.equal(
    db.prepare("SELECT status FROM analysis_jobs").get().status,
    "complete",
  );
  assert.equal(db.prepare("SELECT slot FROM analysis_jobs").get().slot, null);
  const reuse = await (
    await worker.fetch(req("/v1/analysis/prepare", centralSource), env)
  ).json();
  assert.equal(reuse.status, "complete");
  assert.equal(reuse.lease, undefined);
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM analysis_requests").get().n,
    1,
  );
  const scouting = await worker.fetch(readerReq("status"), env);
  assert.equal((await scouting.json()).jobs[0].status, "complete");
  db.close();
});

test("raderingsspärrade spelare startar ingen central analys", async () => {
  const { db, env } = await centralFixture();
  db.prepare("INSERT INTO excluded_players(player_id) VALUES(?)").run(
    centralSource.links[0].player_id,
  );
  assert.equal(
    (await worker.fetch(readerReq("prepare", centralSource), env)).status,
    403,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM analysis_requests").get().n,
    0,
  );
  db.close();
});

test("ansluten arbetare håller heartbeat medan central analys är avstängd utan att få jobb", async () => {
  const { db, env } = await centralFixture();
  const j = await (
    await worker.fetch(readerReq("prepare", centralSource), env)
  ).json();
  await worker.fetch(
    readerReq("download", { ...j, url: "https://demo.example/authorized" }),
    env,
  );
  env.CENTRAL_ANALYSIS_ENABLED = "false";
  const result = await (
    await worker.fetch(req("/v1/analysis/worker/claim", {}), env)
  ).json();
  assert.equal(result.job, null);
  assert.equal(result.enabled, false);
  assert.equal(
    db.prepare("SELECT status FROM analysis_jobs").get().status,
    "queued",
  );
  assert.ok(
    db.prepare("SELECT last_seen FROM analysis_service").get().last_seen,
  );
  assert.equal(
    (await worker.fetch(readerReq("worker/heartbeat", {}), env)).status,
    403,
  );
  assert.equal(
    (await (await worker.fetch(readerReq("capabilities"), env)).json())
      .available,
    false,
  );
  db.close();
});

test("lika vanliga områden behåller samma nämnare och ordning som lokalt", () => {
  for (const labels of [["Window", "Connector"], ["Connector", "Window"]]) {
    const rows = [...labels,...labels,null,"Radarcell 30"].map(value=>({
      player_id:"1", metric:"position_20s", side:"ct", value
    }));
    const match = {created_at:"2026-02-01 10:00:00",metrics:JSON.stringify(metricCounts(rows,"1"))};
    const result = compactProfile([match], "ct");
    const m=result.metrics[0];
    assert.equal(m.value,"Lika vanligt i 2 områden");
    assert.deepEqual(m.distribution,[{label:"Connector",rounds:2},{label:"Window",rounds:2}]);
    assert.deepEqual([m.numerator,m.located,m.denominator],[2,4,6]);
    assert.equal(m.sufficient,false);
  }
});
