import { QueueView } from "./QueueView";
import { useState, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Crosshair,
  LayoutDashboard,
  Users,
  Upload,
  Map,
  ArrowUpRight,
  Search,
  ChevronRight,
  Play,
  Pause,
  ChevronLeft,
  Trash2,
  Plus,
  ArrowRight,
} from "lucide-react";
import { MapsProvider, MapRadar, MapLibrary, useMaps } from "./MapRadar";
import { Button, Panel, Empty, PageHeading, DataState } from "./ui";
import "./style.css";
type MatchSummary = {
  id: number;
  source: string;
  source_id: string;
  map: string;
  rounds: number;
  players: number;
  completeness: string;
};
type Player = { id: string; name: string; maps: string[]; matches: number };
type Evidence = {
  local_source_id?: string;
  source: string;
  t?: number;
  round: number;
  source_id: string;
  x?: number;
  y?: number;
  z?: number;
  coordinate_space?: string;
};
type Metric = {
  metric: string;
  value: string | null;
  numerator: number;
  denominator: number;
  matches: number;
  distribution?: { label: string; rounds: number }[];
  located?: number;
  confidence: string;
  sufficient: boolean;
  date_range: string[] | null;
  limitations: string[];
  evidence: Evidence[];
};
type Profile = {
  player: Player;
  map: string;
  side: string;
  metrics: Metric[];
  summary: string[];
  status: string;
  unsupported: string[];
  latest_match?: {
    scope: string;
    played_at?: string;
    tags: string[];
    limitations: string[];
  };
};
type Point = {
  player_id: string;
  t: number;
  x: number;
  y: number;
  z: number;
  angle?: number;
  alive: boolean;
  side: string;
};
type Round = {
  number: number;
  start: number;
  end: number;
  freeze_end: number;
  positions: Point[];
  events: {
    type: string;
    t: number;
    player_id?: string;
    target_id?: string;
    weapon?: string;
  }[];
};
type Detail = {
  data: {
    coordinate_space: string;
    source: string;
    players: Player[];
    rounds: Round[];
  };
  map: string;
};
type Dashboard = {
  matches: number;
  players: number;
  rounds: number;
  complete: number;
  recent: MatchSummary[];
};
async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch("/api" + path, options);
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: r.statusText }));
    throw Error(
      typeof err.detail === "string"
        ? err.detail
        : "Uppgifterna kunde inte sparas. Kontrollera fälten.",
    );
  }
  return r.json();
}
const pages = [
  ["dashboard", "Översikt", LayoutDashboard],
  ["players", "Spelare", Users],
  ["lobby", "Lobbyscouting", Crosshair],
  ["matches", "Matchutforskare", Map],
  ["import", "Importera", Upload],
  ["queue", "Importkö", Upload],
] as const;
const title = (metric: string) =>
  metric === "areas_10_30s"
    ? "Områden vid 10/20/30 s"
    : metric === "damage_0_20s"
      ? "Skada under första 20 s"
      : metric === "position_0s"
        ? "Startposition"
        : metric === "opening_duel"
          ? "Första duellen"
          : `Position efter ${metric.match(/\d+/)?.[0]} sekunder`;
function App() {
  const maps = useMaps(),
    params = new URLSearchParams(location.search);
  const [page, setPage] = useState(location.hash.slice(1) || "dashboard"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null),
    [players, setPlayers] = useState<Player[]>([]),
    [matches, setMatches] = useState<MatchSummary[]>([]),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState(""),
    [map, setMap] = useState(params.get("map") || ""),
    [side, setSide] = useState("ct"),
    [profile, setProfile] = useState<Profile | null>(null),
    [detail, setDetail] = useState<Detail | null>(null),
    [round, setRound] = useState(0),
    [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1),
    [focus, setFocus] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [message, setMessage] = useState(""),
    [roster, setRoster] = useState(
      params.get("players")?.split(",").join("\n") || "",
    ),
    [reports, setReports] = useState<(Profile | { missing: string })[]>([]),
    [identity, setIdentity] = useState({ esplay_id: "", source_url: "" });
  const mapName = (id: string) => maps[id]?.name || "Karta";
  function nav(p: string) {
    setPage(p);
    location.hash = p;
    setError("");
  }
  useEffect(() => {
    const fn = () => setPage(location.hash.slice(1) || "dashboard");
    addEventListener("hashchange", fn);
    return () => removeEventListener("hashchange", fn);
  }, []);
  useEffect(() => {
    let current = true;
    Promise.all([
      api<Dashboard>("/dashboard"),
      api<Player[]>("/players"),
      api<MatchSummary[]>("/matches"),
    ])
      .then(([d, p, m]) => {
        if (current) {
          setDashboard(d);
          setPlayers(p);
          setMatches(m);
        }
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [revision]);
  useEffect(() => {
    if (!selected || !map) return;
    let current = true;
    setProfile(null);
    api<Profile>(
      `/players/${encodeURIComponent(selected)}/profile?map=${encodeURIComponent(map)}&side=${side}`,
    )
      .then((p) => {
        if (current) setProfile(p);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [selected, map, side, revision]);
  const activeRound = detail?.data.rounds[round];
  useEffect(() => {
    if (!playing || !activeRound || page !== "matches") return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = Math.round((now - last) * speed);
      last = now;
      setTime((t) => Math.min(activeRound.end, t + elapsed));
    }, 50);
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [playing, activeRound, page, speed]);
  useEffect(() => {
    if (page !== "matches" || (activeRound && time >= activeRound.end))
      setPlaying(false);
  }, [page, time, activeRound]);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function upload() {
    if (!file) return;
    await run(async () => {
      let result: { status: string; notice?: string };
      if (file.name.toLowerCase().endsWith(".dem")) {
        const form = new FormData();
        form.append("file", file);
        result = await api("/import/demo", { method: "POST", body: form });
      } else {
        result = await api("/import/json", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(JSON.parse(await file.text())),
        });
      }
      setMessage(
        result.status === "duplicate"
          ? "Matchen finns redan. Ingen dubbelimport."
          : "Import klar. Analysen är sparad.",
      );
      if (result.notice) setMessage((message) => message + " " + result.notice);
      setRevision((r) => r + 1);
    });
  }
  function selectPlayer(p: Player) {
    setSelected(p.id);
    setMap(p.maps[0] || "");
    nav("players");
  }
  async function openMatch(
    id: number,
    jump?: { evidence: Evidence; player: string },
  ) {
    await run(async () => {
      const d = await api<Detail>(`/matches/${id}`);
      const index = jump
        ? d.data.rounds.findIndex((r) => r.number === jump.evidence.round)
        : 0;
      const selectedRound = d.data.rounds[index];
      if (
        !selectedRound ||
        (jump && !d.data.players.some((p) => p.id === jump.player))
      )
        throw Error("Rundan finns inte längre i matchen.");
      const moment = jump?.evidence.t ?? selectedRound.freeze_end;
      setDetail(d);
      setRound(index);
      setTime(
        Math.max(selectedRound.start, Math.min(moment, selectedRound.end)),
      );
      setPlaying(false);
      setFocus(jump?.player ?? "");
      nav("matches");
      if (jump)
        requestAnimationFrame(() =>
          document.getElementById("timeline")?.focus(),
        );
    });
  }
  function changeRound(index: number) {
    if (!detail) return;
    setRound(index);
    setTime(detail.data.rounds[index].freeze_end);
    setPlaying(false);
  }
  const filtered = players.filter(
    (p) =>
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.id.includes(query),
  );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a href="#dashboard" className="brand" aria-label="Esplay Scout">
          <Crosshair size={25} />
          <span>
            esplay <strong>scout</strong>
          </span>
        </a>
        <span className="workspace-label">DIN ARBETSYTA</span>
        <nav aria-label="Huvudmeny">
          {pages.map(([id, label, Icon]) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              onClick={() => nav(id)}
              aria-current={page === id ? "page" : undefined}
            >
              <Icon size={18} />
              <span>{label}</span>
              {page === id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <DataState>Lokal databas</DataState>
          <p>Fristående projekt. Inte skapat av Esplay. Delning är valfri.</p>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span>{pages.find((p) => p[0] === page)?.[1]}</span>
          <div>
            <span className="muted">CS2 / Esplay</span>
            <Button variant="ghost" onClick={() => nav("import")}>
              <Plus size={15} />
              Ny import
            </Button>
          </div>
        </header>
        <div className="content">
          {error && (
            <div role="alert" className="notice error">
              {error}
            </div>
          )}
          {busy && (
            <div role="status" className="notice">
              Bearbetar matchen…
            </div>
          )}
          {page === "dashboard" && (
            <>
              <PageHeading
                section="Översikt"
                title="Förbered nästa match."
                description="Läs motståndets mönster. Granska underlaget. Ta med det som håller."
              >
                <Button variant="primary" onClick={() => nav("import")}>
                  <Plus size={16} />
                  Importera match
                </Button>
              </PageHeading>
              <div className="stat-strip">
                {[
                  ["Matcher", dashboard?.matches],
                  ["Spelare", dashboard?.players],
                  ["Analyserade rundor", dashboard?.rounds],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value ?? "…"}</strong>
                  </div>
                ))}
                <div className="stat-note">
                  <DataState>Redo för analys</DataState>
                  <small>Uppdateras efter varje import.</small>
                </div>
              </div>
              <div className="dashboard-grid">
                <Panel>
                  <div className="section-heading">
                    <h2>Senaste matcher</h2>
                    <Button variant="ghost" onClick={() => nav("matches")}>
                      Visa alla
                      <ArrowUpRight size={14} />
                    </Button>
                  </div>
                  {dashboard?.recent.length ? (
                    dashboard.recent.map((m) => (
                      <MatchCard
                        key={m.id}
                        m={m}
                        onClick={() => openMatch(m.id)}
                      />
                    ))
                  ) : (
                    <Empty
                      title="Bygg ditt första underlag"
                      text="Importera en match så skapar vi spelarprofiler från dess positioner och händelser."
                    >
                      <Button onClick={() => nav("import")}>
                        Välj matchfil
                        <ArrowRight size={14} />
                      </Button>
                    </Empty>
                  )}
                </Panel>
                <Panel className="brief-panel">
                  <p className="eyebrow">Scoutens princip</p>
                  <h2>En slutsats är bara så bra som underlaget.</h2>
                  <p className="muted">
                    Profilerna skiljer återkommande mönster från enskilda
                    observationer. Saknas tillräckligt många matcher säger vi
                    det.
                  </p>
                  <div className="divider" />
                  <dl>
                    <div>
                      <dt>Positioner</dt>
                      <dd>10, 20 och 30 sekunder</dd>
                    </div>
                    <div>
                      <dt>Dueller</dt>
                      <dd>Deltagande i första duellen</dd>
                    </div>
                    <div>
                      <dt>Avancerade vanor</dt>
                      <dd>Inte tillräckligt verifierat ännu</dd>
                    </div>
                  </dl>
                </Panel>
              </div>
            </>
          )}
          {page === "players" && (
            <>
              <PageHeading
                section="Spelarscouting"
                title="Lär känna motståndet."
                description="Sparade matcher, uppdelade per karta och sida."
              />
              <div className="search-box">
                <Search size={17} />
                <input
                  aria-label="Sök spelare"
                  placeholder="Sök namn eller Steam-ID"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <span>{filtered.length} spelare</span>
              </div>
              <div className="player-layout">
                <Panel className="player-list">
                  {filtered.length ? (
                    filtered.map((p) => (
                      <button
                        className={`player-row ${selected === p.id ? "chosen" : ""}`}
                        key={p.id}
                        onClick={() => selectPlayer(p)}
                      >
                        <span className="avatar">
                          {p.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span>
                          <strong>{p.name}</strong>
                          <small>
                            {p.matches} {p.matches === 1 ? "match" : "matcher"}{" "}
                            · {p.maps.map(mapName).join(", ")}
                          </small>
                          <span className="sr-only">{p.id}</span>
                        </span>
                        <ChevronRight size={15} />
                      </button>
                    ))
                  ) : (
                    <Empty
                      title="Inga spelare hittades"
                      text="Prova ett annat namn eller importera fler matcher."
                    />
                  )}
                </Panel>
                <Panel className="profile-panel">
                  {selected ? (
                    <>
                      <div className="filters">
                        <select
                          className="field"
                          aria-label="Karta"
                          value={map}
                          onChange={(e) => setMap(e.target.value)}
                        >
                          {players
                            .find((p) => p.id === selected)
                            ?.maps.map((m) => (
                              <option key={m} value={m}>
                                {mapName(m)}
                              </option>
                            ))}
                        </select>
                        <select
                          className="field"
                          aria-label="Sida"
                          value={side}
                          onChange={(e) => setSide(e.target.value)}
                        >
                          <option value="ct">CT</option>
                          <option value="t">T</option>
                        </select>
                      </div>
                      {profile ? (
                        <Report
                          profile={profile}
                          matches={matches}
                          jump={(id, evidence) =>
                            void openMatch(id, {
                              evidence,
                              player: profile.player.id,
                            })
                          }
                        />
                      ) : (
                        <div className="skeleton" aria-label="Laddar profil" />
                      )}
                      <details className="identity-panel">
                        <summary>Koppla verifierat Esplay-ID</summary>
                        <p>
                          Koppla endast efter att du kontrollerat att
                          Esplay-profilens Steam-länk är den valda spelaren.
                        </p>
                        <input
                          className="field"
                          aria-label="Esplay-ID"
                          placeholder="Numeriskt Esplay-ID"
                          value={identity.esplay_id}
                          onChange={(e) =>
                            setIdentity({
                              ...identity,
                              esplay_id: e.target.value,
                            })
                          }
                        />
                        <input
                          className="field"
                          aria-label="Verifierad profillänk"
                          placeholder="https://esplay.com/u/…"
                          value={identity.source_url}
                          onChange={(e) =>
                            setIdentity({
                              ...identity,
                              source_url: e.target.value,
                            })
                          }
                        />
                        <Button
                          onClick={() =>
                            run(async () => {
                              await api("/identities", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  ...identity,
                                  player_id: selected,
                                }),
                              });
                              setMessage("Profilkoppling sparad.");
                            })
                          }
                        >
                          Spara profilkoppling
                        </Button>
                        <p>{message}</p>
                      </details>
                    </>
                  ) : (
                    <Empty
                      title="Välj en spelare"
                      text="Öppna en profil för att se mönster och mätbara observationer."
                    />
                  )}
                </Panel>
              </div>
            </>
          )}
          {page === "queue" && <QueueView />}
          {page === "import" && (
            <>
              <PageHeading
                section="Ditt underlag"
                title="Lägg till en match."
                description="En importerad match blir början på ett bättre beslutsunderlag."
              />
              <Panel className="import-panel">
                <span className="upload-symbol">
                  <Upload size={28} />
                </span>
                <h2>Välj en CS2-demo</h2>
                <p className="muted">
                  En legitimt nedladdad .dem eller normaliserad JSON-fil.
                  <br />
                  Demofiler upp till 512 MB.
                </p>
                <input
                  className="field"
                  aria-label="Matchfil"
                  type="file"
                  accept=".dem,.json"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setMessage("");
                  }}
                />
                <Button
                  variant="primary"
                  disabled={!file || busy}
                  onClick={upload}
                >
                  {busy ? "Analyserar…" : "Importera och analysera"}
                </Button>
                {message && (
                  <p role="status" className="notice success">
                    {message}
                  </p>
                )}
              </Panel>
              <div className="import-footnotes">
                <div>
                  <h3>En match, en import.</h3>
                  <p>
                    Dubbletter känns igen automatiskt. Tidigare importerade
                    filer behöver inte analyseras på nytt.
                  </p>
                </div>
                <div>
                  <h3>Din egen matchdata.</h3>
                  <p>
                    Ingen Steam-inloggning behövs. Råfilen sparas inte efter
                    bearbetning. Automatisk replayinsamling är avstängd.
                  </p>
                </div>
              </div>
            </>
          )}
          {page === "lobby" && (
            <>
              <PageHeading
                section="Matchförberedelser"
                title="Fem motståndare. Ett underlag."
                description="Tillägget kan fylla i spelare från Esplay. Du kan också ange fem stabila identifierare manuellt."
              />
              <Panel className="lobby-form">
                <div>
                  <label htmlFor="opponents">Motståndare</label>
                  <textarea
                    id="opponents"
                    className="field"
                    rows={5}
                    value={roster}
                    onChange={(e) => setRoster(e.target.value)}
                    placeholder="Ett Steam-ID eller esplay:ID per rad"
                  />
                </div>
                <div>
                  <label htmlFor="lobby-map">Karta</label>
                  <select
                    id="lobby-map"
                    className="field"
                    value={map}
                    onChange={(e) => setMap(e.target.value)}
                  >
                    <option value="">Välj karta</option>
                    {Object.entries(maps).map(([id, m]) => (
                      <option value={id} key={id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="lobby-side">Sida att scouta</label>
                  <select
                    id="lobby-side"
                    className="field"
                    value={side}
                    onChange={(e) => setSide(e.target.value)}
                  >
                    <option value="ct">CT</option>
                    <option value="t">T</option>
                  </select>
                  <Button
                    variant="primary"
                    disabled={!map || busy}
                    onClick={() =>
                      run(async () => {
                        const ids = roster.split(/\s+/).filter(Boolean);
                        if (ids.length !== 5)
                          throw Error(
                            "Ange exakt fem motståndares identifierare.",
                          );
                        setReports(
                          await Promise.all(
                            ids.map(async (id) => {
                              let resolved = id;
                              if (id.startsWith("esplay:")) {
                                const r = await api<{ player_id?: string }>(
                                  "/identities/resolve?esplay_id=" +
                                    id.slice(7),
                                );
                                if (!r.player_id) return { missing: id };
                                resolved = r.player_id;
                              }
                              return api<Profile>(
                                `/players/${encodeURIComponent(resolved)}/profile?map=${encodeURIComponent(map)}&side=${side}`,
                              ).catch(() => ({ missing: id }));
                            }),
                          ),
                        );
                      })
                    }
                  >
                    Visa scouting
                    <ArrowRight size={15} />
                  </Button>
                </div>
              </Panel>
              <div className="lobby-reports">
                {reports.map((p, i) => (
                  <Panel key={i}>
                    {"missing" in p ? (
                      <Empty
                        title={`Motståndare ${i + 1}`}
                        text="Ingen scoutingdata"
                      />
                    ) : (
                      <Report profile={p} compact />
                    )}
                  </Panel>
                ))}
              </div>
            </>
          )}
          {page === "matches" && (
            <>
              <PageHeading
                section="Matchutforskare"
                title="Spelet, runda för runda."
                description="Se var spelarna rörde sig och vilka händelser som formade rundan."
              />
              <div className="match-layout">
                <Panel className="match-list">
                  {matches.length ? (
                    matches.map((m) => (
                      <div key={m.id}>
                        <MatchCard m={m} onClick={() => openMatch(m.id)} />
                        <Button
                          className="delete-button"
                          variant="ghost"
                          onClick={() =>
                            run(async () => {
                              await api(`/matches/${m.id}`, {
                                method: "DELETE",
                              });
                              setDetail(null);
                              setRevision((r) => r + 1);
                            })
                          }
                        >
                          <Trash2 size={12} />
                          Radera match
                        </Button>
                      </div>
                    ))
                  ) : (
                    <Empty
                      title="Inga matcher ännu"
                      text="Importera en match för att börja granska."
                    />
                  )}
                </Panel>
                <Panel>
                  {detail && activeRound ? (
                    <>
                      <div className="section-heading">
                        <h2>{mapName(detail.map)}</h2>
                        <span className="chip">Runda {activeRound.number}</span>
                      </div>
                      <div className="round-controls">
                        <Button
                          variant="ghost"
                          aria-label="Föregående runda"
                          disabled={round === 0}
                          onClick={() => changeRound(round - 1)}
                        >
                          <ChevronLeft size={16} />
                        </Button>
                        <select
                          className="field"
                          aria-label="Runda"
                          value={round}
                          onChange={(e) => changeRound(Number(e.target.value))}
                        >
                          {detail.data.rounds.map((r, i) => (
                            <option value={i} key={r.number}>
                              Runda {r.number}
                            </option>
                          ))}
                        </select>
                        <Button
                          variant="ghost"
                          aria-label="Nästa runda"
                          disabled={round === detail.data.rounds.length - 1}
                          onClick={() => changeRound(round + 1)}
                        >
                          <ChevronRight size={16} />
                        </Button>
                        <select
                          className="field"
                          aria-label="Fokusera spelare"
                          value={focus}
                          onChange={(e) => setFocus(e.target.value)}
                        >
                          <option value="">Alla spelare</option>
                          {detail.data.players.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Movement
                        round={activeRound}
                        players={detail.data.players.filter(
                          (p) => !focus || p.id === focus,
                        )}
                        time={time}
                        mapName={detail.map}
                        space={detail.data.coordinate_space}
                      />
                      <div className="timeline-controls">
                        <Button
                          variant="secondary"
                          aria-label={playing ? "Pausa" : "Spela"}
                          onClick={() => {
                            if (time >= activeRound.end)
                              setTime(activeRound.freeze_end);
                            setPlaying(!playing);
                          }}
                        >
                          {playing ? <Pause size={16} /> : <Play size={16} />}
                        </Button>
                        <select
                          className="field playback-speed"
                          aria-label="Uppspelningshastighet"
                          value={speed}
                          onChange={(e) => setSpeed(Number(e.target.value))}
                        >
                          {[0.5, 1, 2, 4].map((rate) => (
                            <option key={rate} value={rate}>
                              {rate.toLocaleString("sv-SE")}×
                            </option>
                          ))}
                        </select>
                        <div>
                          <label htmlFor="timeline">
                            {time < activeRound.freeze_end
                              ? "Frysfas"
                              : `${((time - activeRound.freeze_end) / 1000).toFixed(1)} s efter rundstart`}
                          </label>
                          <input
                            id="timeline"
                            aria-label="Tidslinje"
                            type="range"
                            min={activeRound.start}
                            max={activeRound.end}
                            step={1}
                            value={time}
                            onChange={(e) => {
                              setTime(Number(e.target.value));
                              setPlaying(false);
                            }}
                          />
                        </div>
                      </div>
                      <div className="event-list">
                        {activeRound.events
                          .filter((e) => e.t <= time)
                          .slice(-10)
                          .reverse()
                          .map((e, i) => (
                            <button
                              key={i}
                              onClick={() => {
                                setTime(e.t);
                                setPlaying(false);
                              }}
                            >
                              <time>
                                {Math.max(
                                  0,
                                  (e.t - activeRound.freeze_end) / 1000,
                                ).toFixed(1)}{" "}
                                s
                              </time>
                              <span>
                                {detail.data.players.find(
                                  (p) => p.id === e.player_id,
                                )?.name || "Spelare"}{" "}
                                {e.type === "kill"
                                  ? "eliminerade"
                                  : e.type === "damage"
                                    ? "skadade"
                                    : "avfyrade"}{" "}
                                {detail.data.players.find(
                                  (p) => p.id === e.target_id,
                                )?.name || e.weapon}
                              </span>
                            </button>
                          ))}
                      </div>
                    </>
                  ) : (
                    <Empty
                      title="Öppna en match"
                      text="Välj en match för att följa rundorna."
                    />
                  )}
                </Panel>
              </div>
              <MapLibrary />
            </>
          )}
          <footer>
            <span>Esplay Scout</span>
            <span>Byggt på ditt matchunderlag.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
function MatchCard({ m, onClick }: { m: MatchSummary; onClick: () => void }) {
  const maps = useMaps(),
    info = maps[m.map];
  return (
    <button className="match-row" onClick={onClick}>
      <span className="map-thumb">
        {info?.image ? <img src={info.image} alt="" /> : <Map size={22} />}
      </span>
      <span>
        <strong>{info?.name || "Match"}</strong>
        <small>
          {m.rounds} rundor · {m.players} spelare
        </small>
      </span>
      <ArrowUpRight size={16} />
    </button>
  );
}
function Report({
  profile,
  compact = false,
  matches = [],
  jump,
}: {
  profile: Profile;
  matches?: MatchSummary[];
  jump?: (id: number, e: Evidence) => void;
  compact?: boolean;
}) {
  const maps = useMaps();
  const [time, setTime] = useState("position_20s");
  const position = profile.metrics.find((m) => m.metric === time);
  const points =
    position?.evidence.flatMap((e) =>
      typeof e.x === "number" && typeof e.y === "number"
        ? [
            {
              x: e.x,
              y: e.y,
              z: e.z,
              coordinate_space: e.coordinate_space || "world",
              side: profile.side,
            },
          ]
        : [],
    ) || [];
  return (
    <div className="scouting-report">
      <div className="profile-heading">
        <span className="avatar large">
          {profile.player.name.slice(0, 2).toUpperCase()}
        </span>
        <div>
          <h2>{profile.player.name}</h2>
          <p>
            {maps[profile.map]?.name || "Karta"} <span> / </span>
            {profile.side.toUpperCase()}
          </p>
        </div>
      </div>
      {profile.summary?.length ? (
        <ul className="insight-list">
          {profile.summary.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : profile.latest_match?.tags.length ? (
        <div className="insufficient">
          <span>
            {profile.latest_match.scope === "latest_known_match"
              ? "Senaste kartmatchen i underlaget"
              : "Senast analyserade kartmatchen"}{" "}
            · 1 match
          </span>
          {profile.latest_match.played_at && (
            <p>
              {new Date(profile.latest_match.played_at).toLocaleString("sv-SE")}
            </p>
          )}
          <ul>
            {profile.latest_match.tags.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <p>Underlaget omfattar en enda match.</p>
        </div>
      ) : (
        <div className="insufficient">
          <span>Otillräcklig data</span>
          <p>
            Fler matcher behövs för att beskriva återkommande vanor. Enskilda
            observationer finns nedan.
          </p>
        </div>
      )}
      {!compact && (
        <>
          <div className="section-heading observations-heading">
            <h3>Observerade positioner</h3>
            <div className="segmented">
              {[10, 20, 30].map((t) => (
                <button
                  key={t}
                  className={time === `position_${t}s` ? "selected" : ""}
                  onClick={() => setTime(`position_${t}s`)}
                >
                  {t} s
                </button>
              ))}
            </div>
          </div>
          {position?.distribution?.length ? (
            <section className="area-counts" aria-label="Vanligaste områden">
              {position.distribution.map(({ label, rounds }) => (
                <div key={label}>
                  <span>{label}</span>
                  <progress
                    value={rounds}
                    max={position.denominator}
                    aria-label={label}
                  />
                  <span>
                    {rounds}/{position.denominator}
                  </span>
                </div>
              ))}
              <small>
                {position.located} av {position.denominator} positioner kunde
                namnges. Varje stapel räknas mot alla uppmätta rundor.
              </small>
            </section>
          ) : (
            <p className="position-name">
              {position?.value ||
                "Ingen namngiven position vid den här tidpunkten."}
            </p>
          )}
          <MapRadar
            mapName={profile.map}
            points={points}
            caption="Varje punkt är en observerad position. Ingen plats anges där matchningen är osäker."
          />
        </>
      )}
      <div className="metric-list">
        {profile.metrics.map((m) => (
          <details className="metric" key={m.metric}>
            <summary>
              <span>{title(m.metric)}</span>
              <span className="metric-preview">
                {m.sufficient
                  ? m.metric === "opening_duel"
                    ? `${Math.round((m.numerator / m.denominator) * 100)} %`
                    : m.value
                  : "Otillräcklig data"}
                <ChevronRight size={13} />
              </span>
            </summary>
            <div className="metric-detail">
              {m.value && <h3>{m.value}</h3>}
              <p>
                {m.value && (
                  <>
                    {Math.round((m.numerator / m.denominator) * 100)} % i provet
                    ·{" "}
                  </>
                )}
                {m.value ? `${m.numerator}/${m.denominator}` : m.denominator}{" "}
                mätbara rundor · {m.matches}{" "}
                {m.matches === 1 ? "match" : "matcher"}
              </p>
              <p className="muted">
                {m.date_range
                  ? m.date_range.map((d) => d.slice(0, 10)).join(" – ")
                  : "Matchdatum saknas"}
              </p>
              {m.limitations.map((l) => (
                <p className="muted" key={l}>
                  {l}
                </p>
              ))}
              <RoundLinks rows={m.evidence} matches={matches} jump={jump} />
            </div>
          </details>
        ))}
      </div>
      {!profile.metrics.length && (
        <p className="muted small">
          Inga mätbara situationer för vald karta och sida.
        </p>
      )}
      <p className="method-note">
        Re-peek, aggression och taktiska råd visas när de kan mätas
        tillförlitligt.
      </p>
    </div>
  );
}
function RoundLinks({
  rows,
  matches,
  jump,
}: {
  rows: Evidence[];
  matches: MatchSummary[];
  jump?: (id: number, e: Evidence) => void;
}) {
  const [all, setAll] = useState(false);
  const numbers = new globalThis.Map<string, number>();
  return (
    <div className="evidence-list">
      {rows.slice(0, all ? rows.length : 20).map((e, i) => {
        const key = JSON.stringify([e.source, e.source_id]);
        if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
        const match = matches.find(
          (item) =>
            item.source === e.source &&
            item.source_id === (e.local_source_id ?? e.source_id),
        );
        const text = "Match " + numbers.get(key) + " · Runda " + e.round;
        return jump && match && e.t != null ? (
          <button
            type="button"
            key={i}
            title="Visa positionen i matchen"
            onClick={() => jump(match.id, e)}
          >
            {text} ↗
          </button>
        ) : (
          <span key={i}>{text}</span>
        );
      })}
      {rows.length > 20 && (
        <button type="button" onClick={() => setAll(!all)}>
          {all ? "Visa färre" : "Visa alla " + rows.length + " rundor"}
        </button>
      )}
    </div>
  );
}
function Movement({
  round,
  players,
  time,
  mapName,
  space,
}: {
  round: Round;
  players: Player[];
  time: number;
  mapName: string;
  space: string;
}) {
  const tracks = useMemo(() => {
    const groups = new globalThis.Map<string, Point[]>();
    for (const point of round.positions) {
      const track = groups.get(point.player_id) ?? [];
      track.push(point);
      groups.set(point.player_id, track);
    }
    for (const track of groups.values()) track.sort((a, b) => a.t - b.t);
    return groups;
  }, [round]);
  const points = players.flatMap((player) => {
    const track =
      tracks.get(player.id)?.filter((p) => p.t <= time && p.t >= time - 5000) ??
      [];
    const p = track.at(-1);
    if (!p || time - p.t > 1000) return [];
    return [
      {
        ...p,
        name: player.name,
        trail: track,
      },
    ];
  });
  return (
    <MapRadar
      mapName={mapName}
      space={space}
      points={points}
      caption="Blå · CT     Sand · T     Spåren visar de senaste fem sekunderna."
    />
  );
}
createRoot(document.getElementById("root")!).render(
  <MapsProvider>
    <App />
  </MapsProvider>,
);
