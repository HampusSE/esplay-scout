import { useEffect, useState } from "react";
import { Button, Panel, PageHeading } from "./ui";
import { useMaps } from "./MapRadar";
type Job = {
  match_id: string;
  map: string | null;
  status: string;
  reason: string | null;
  attempts: number;
  result_id: number | null;
};
type State = {
  storage: { bytes: number; files: number };
  jobs: Job[];
  options: { concurrency: number; paused: boolean };
  provider: {
    status: string;
    automatic_downloads: boolean;
    quota_remaining: number | null;
  };
};
const labels: Record<string, string> = {
  awaiting_link: "Inväntar Esplays demolänk",
  downloading: "Hämtar demofil",
  waiting_file: "Inväntar din matchfil",
  queued: "Köad",
  running: "Analyserar",
  retry: "Försöker igen senare",
  complete: "Scouting uppdaterad",
  paused: "Pausad",
  cancelled: "Avbruten",
  failed: "Filen kunde inte analyseras",
};
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch("/api/pipeline" + path, options);
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(
      typeof d.detail === "string"
        ? d.detail
        : "Importkön kunde inte uppdateras.",
    );
  }
  return r.json();
}
const json = (data: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});
export function QueueView() {
  const maps = useMaps(),
    [data, setData] = useState<State | null>(null),
    [error, setError] = useState(""),
    [url, setUrl] = useState(""),
    [map, setMap] = useState(""),
    [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      setData(await request<State>(""));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    let mounted = true;
    async function poll() {
      try {
        const d = await request<State>("");
        if (mounted) {
          setData(d);
          setError("");
        }
      } catch (e) {
        if (mounted) setError((e as Error).message);
      }
    }
    void poll();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, 3000);
    return () => {
      mounted = false;
      clearInterval(t);
    };
  }, []);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        section="Automatisk analys"
        title="Din importkö."
        description="Sparad scouting visas direkt. Nya lokala matchfiler analyseras i bakgrunden."
      />
      <Panel>
        <p className="notice">
          Använd ”Hämta demos” vid Lag A eller Lag B i Esplays matchlobby för
          att hämta en senaste tillgänglig kartmatch per spelare. Analystjänsten
          måste vara igång. Esplays inloggning, abonnemang och kvoter gäller;
          redan analyserade matcher återanvänds. Du kan även välja en fil här.
        </p>
        <div className="filters">
          <input
            className="field"
            aria-label="Matchlänk till importkö"
            placeholder="Esplay-matchens länk eller ID"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <select
            className="field"
            aria-label="Karta för importkö"
            value={map}
            onChange={(e) => setMap(e.target.value)}
          >
            <option value="">Karta inte angiven</option>
            {Object.entries(maps).map(([id, m]) => (
              <option key={id} value={id}>
                {m.name}
              </option>
            ))}
          </select>
          <Button
            disabled={busy || !url}
            onClick={() =>
              run(async () => {
                let id = url.trim();
                if (id.startsWith("https://")) {
                  const parsed = new URL(id);
                  if (parsed.hostname !== "esplay.com")
                    throw Error("Ange en Esplay-match.");
                  id = parsed.pathname.match(/^\/m\/([\w-]+)/)?.[1] || "";
                }
                if (!/^[\w-]{4,100}$/.test(id))
                  throw Error("Matchens ID kunde inte läsas.");
                await request(
                  "/plan",
                  json({
                    opponents: [],
                    map: map || null,
                    references: [{ match_id: id, map: map || null }],
                  }),
                );
                setUrl("");
              })
            }
          >
            Lägg till match
          </Button>
        </div>
        {data && (
          <div className="filters">
            <Button
              disabled={busy}
              onClick={() =>
                run(() =>
                  request(
                    "/options",
                    json({ ...data.options, paused: !data.options.paused }),
                  ),
                )
              }
            >
              {data.options.paused ? "Återuppta kön" : "Pausa kön"}
            </Button>
            <label>
              Samtidiga analyser{" "}
              <select
                className="field"
                aria-label="Antal samtidiga analyser"
                value={data.options.concurrency}
                onChange={(e) =>
                  run(() =>
                    request(
                      "/options",
                      json({
                        ...data.options,
                        concurrency: Number(e.target.value),
                      }),
                    ),
                  )
                }
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
              </select>
            </label>
            <Button
              disabled={busy}
              onClick={() => run(() => request("/cleanup", { method: "POST" }))}
            >
              Frigör avbrutna filer
            </Button>
            <span className="muted">
              {Math.round(data.storage.bytes / 1024 / 1024)} MB ·{" "}
              {data.jobs.length} unika matcher · Extern kvot: inte verifierad
            </span>
          </div>
        )}
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
      </Panel>
      <div className="lobby-reports">
        {data?.jobs.map((j) => (
          <Panel key={j.match_id}>
            <h3>{maps[j.map || ""]?.name || "Karta inte angiven"}</h3>
            <p>{j.match_id}</p>
            <p role="status">{labels[j.status] || "Inväntar åtgärd"}</p>
            {j.reason && (
              <p className="muted">
                {j.reason === "provider_permission_required"
                  ? "Ladda ner matchen via ditt konto och välj filen."
                  : j.reason.startsWith("invalid_artifact")
                    ? "Kontrollera att filen hör till matchen och har rätt karta."
                    : j.reason === "temporary"
                      ? "Tillfälligt problem. Försöker igen automatiskt."
                      : j.reason === "shared_reuse"
                        ? "Analysen fanns redan i den gemensamma databasen."
                        : j.reason === "recovered_after_restart"
                          ? "Återupptagen efter omstart."
                          : j.reason === "worker_error"
                            ? "Ett tillfälligt analysproblem. Ett nytt försök planeras."
                            : j.reason === "rate_limit"
                              ? "Inväntar nästa tillåtna försök."
                              : j.reason}
              </p>
            )}
            <div className="actions">
              {!j.match_id.startsWith("local-") && (
                <a
                  className="button button-secondary"
                  href={
                    "https://esplay.com/m/" + encodeURIComponent(j.match_id)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Öppna match
                </a>
              )}
              {j.status !== "complete" && (
                <>
                  <input
                    aria-label={"Matchfil för " + j.match_id}
                    className="field"
                    type="file"
                    accept=".dem,.json"
                    disabled={busy || j.status === "running"}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        void run(async () => {
                          const body = new FormData();
                          body.append("file", f);
                          await request("/jobs/" + j.match_id + "/file", {
                            method: "POST",
                            body,
                          });
                        });
                    }}
                  />
                  {["pause", "resume", "cancel"].map((action) => (
                    <Button
                      key={action}
                      disabled={busy}
                      onClick={() =>
                        run(() =>
                          request(
                            "/jobs/" + j.match_id + "/action",
                            json({ action }),
                          ),
                        )
                      }
                    >
                      {action === "pause"
                        ? "Pausa"
                        : action === "resume"
                          ? "Återuppta"
                          : "Avbryt"}
                    </Button>
                  ))}
                </>
              )}
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}
