import { DemoReader, EntityMode } from "cs2parser";
import { Decompress } from "fzstd";
import { empty, type Recording, type Rounds } from "./browser-book";

const send = (data: unknown) => self.postMessage(data);
const limit = 384 * 1024 * 1024;
async function decode(file: Blob) {
  if (!file.size || file.size > limit) throw Error("size");
  const prefix = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  let stream = file.stream();
  let total = 0;
  const chunks: BlobPart[] = [];
  function append(chunk: Uint8Array) {
    total += chunk.length;
    if (total > limit) throw Error("size");
    chunks.push(chunk.slice());
  }
  if (prefix[0] === 0x1f && prefix[1] === 0x8b)
    stream = stream.pipeThrough(new DecompressionStream("gzip"));
  else if (
    prefix[0] === 0x28 &&
    prefix[1] === 0xb5 &&
    prefix[2] === 0x2f &&
    prefix[3] === 0xfd
  ) {
    const decoder = new Decompress(append);
    const input = stream.getReader();
    for (;;) {
      const part = await input.read();
      if (part.done) break;
      decoder.push(part.value);
    }
    decoder.push(new Uint8Array(), true);
    return new Blob(chunks).arrayBuffer();
  } else return file.arrayBuffer();
  const input = stream.getReader();
  for (;;) {
    const part = await input.read();
    if (part.done) break;
    append(part.value);
  }
  return new Blob(chunks).arrayBuffer();
}
async function download(url: string) {
  const u = new URL(url);
  if (
    u.origin !== "https://s3.eu-central-1.wasabisys.com" ||
    u.username ||
    u.password ||
    u.hash
  )
    throw Error("link");
  const res = await fetch(u, {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok || !res.body) throw Error("link");
  const input = res.body.getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  for (;;) {
    const part = await input.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > limit) {
      await input.cancel();
      throw Error("size");
    }
    chunks.push(part.value);
  }
  return new Blob(chunks);
}
type Starter = { team: number; stats: Rounds };
async function parse(file: Blob) {
  const buffer = await decode(file);
  if (new TextDecoder().decode(buffer.slice(0, 7)) !== "PBDEMS2")
    throw Error("demo");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
  const game: Recording = {
    hash: [...digest].map((n) => n.toString(16).padStart(2, "0")).join(""),
    map: "",
    players: {},
    at: Date.now(),
    rounds: 0,
  };
  const reader = new DemoReader({ entities: EntityMode.GAMEPLAY });
  const starters = new Map<string, Starter>();
  const dealt = new Set<string>();
  let start = 0,
    number = -1,
    phase = 10,
    first = true,
    lastProgress = -1;
  reader.on("header", (header) => {
    game.map = header.map_name || "";
  });
  reader.on("progress", (bytes) => {
    const value = Math.floor((100 * bytes) / buffer.byteLength);
    if (value > lastProgress) {
      lastProgress = value;
      send({ progress: value });
    }
  });
  function finish() {
    if (!starters.size) return;
    for (const [id, p] of starters) {
      if (dealt.has(id)) {
        p.stats.damage++;
        p.stats.windows++;
      } else if (phase > 20) p.stats.windows++;
    }
    starters.clear();
  }
  reader.gameEvents.on("round_freeze_end", () => {
    finish();
    const rules = reader.gameRules;
    if (!rules || rules.isWarmup || number === rules.roundsPlayed) return;
    number = rules.roundsPlayed;
    start = reader.currentTime;
    phase = 10;
    first = true;
    dealt.clear();
    for (const p of reader.playerControllers) {
      const team = p.teamNumber,
        id = p.steamId;
      if (
        !p.isAlive ||
        ![2, 3].includes(team) ||
        !/^7656\d{13}$/.test(id) ||
        starters.has(id)
      )
        continue;
      const player = (game.players[id] ??= {
        name: (p.name || id).slice(0, 60),
        ct: empty(),
        t: empty(),
      });
      const stats = team === 2 ? player.t : player.ct;
      stats.rounds++;
      starters.set(id, { team, stats });
    }
    if (starters.size) game.rounds++;
  });
  reader.on("tickend", () => {
    if (!starters.size) return;
    const rules = reader.gameRules;
    if (!rules || rules.isWarmup || rules.roundsPlayed !== number) {
      finish();
      return;
    }
    const elapsed = reader.currentTime - start;
    if (phase > 30 || elapsed < phase) return;
    const target = phase;
    phase += 10;
    if (elapsed > target + 1) return;
    for (const p of reader.playerControllers) {
      const s = starters.get(p.steamId);
      if (!s || !p.isAlive || p.teamNumber !== s.team) continue;
      const place =
        p.pawn?.entity?.properties["CCSPlayerPawn.m_szLastPlaceName"];
      if (!place || !/^[A-Za-z0-9][A-Za-z0-9 _-]{0,47}$/.test(place)) continue;
      const area = place.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
      const counts = s.stats.places[target];
      counts[area] = (Object.hasOwn(counts, area) ? counts[area] : 0) + 1;
    }
  });
  function opponents(attacker?: string, target?: string) {
    const a = starters.get(attacker || ""),
      b = starters.get(target || "");
    return a && b && a.team !== b.team;
  }
  reader.gameEvents.on("player_death", (e) => {
    if (!first || !starters.size) return;
    const a = e.attackerPlayer?.steamId,
      b = e.player?.steamId;
    if (!opponents(a, b)) return;
    first = false;
    for (const [id, s] of starters) {
      s.stats.duels++;
      if (a === id || b === id) s.stats.openings++;
    }
  });
  reader.gameEvents.on("player_hurt", (e) => {
    const a = e.attackerPlayer?.steamId;
    if (
      a &&
      e.dmg_health > 0 &&
      reader.currentTime - start <= 20 &&
      opponents(a, e.player?.steamId)
    )
      dealt.add(a);
  });
  const result = await reader.parseDemo(new Uint8Array(buffer));
  finish();
  if (result.status !== "complete" || !game.rounds || !game.map)
    throw Error("demo");
  return game;
}
self.onmessage = async ({ data }) => {
  try {
    const recording = await parse(data.file || (await download(data.url)));
    send({ recording });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    send({
      error:
        reason === "size"
          ? "Demofilen är större än 384 MB."
          : reason === "link"
            ? "Demolänken fungerar inte. Hämta filen från Esplay och välj den här."
            : "Kunde inte läsa hela matchen. Välj en färdig CS2-demo.",
    });
  }
};
