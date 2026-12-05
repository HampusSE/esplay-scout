import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  ReactNode,
} from "react";
export type Layer = {
  id: string;
  name: string;
  image: string | null;
  min_z?: number;
  max_z?: number;
};
export type MapInfo = {
  local_pack?: boolean;
  geometry_regions?: number;
  geometry_source?: string;
  local_license?: string;
  name: string;
  image: string | null;
  calibration: {
    posX: number;
    posY: number;
    scale: number;
    radarSize: number;
    rotation_degrees?: number;
  } | null;
  layers?: Layer[];
  pools?: string[];
  radar_status?: string;
  callouts: {
    name: string;
    x: number;
    y: number;
    z?: number;
    radius: number;
  }[];
  callout_source?: string;
  source: string | null;
};
const MapContext = createContext<Record<string, MapInfo>>({});
export function MapsProvider({ children }: { children: ReactNode }) {
  const [maps, setMaps] = useState<Record<string, MapInfo>>({});
  useEffect(() => {
    fetch("/api/maps")
      .then((r) => (r.ok ? r.json() : {}))
      .then(setMaps)
      .catch(() => setMaps({}));
  }, []);
  return <MapContext.Provider value={maps}>{children}</MapContext.Provider>;
}
export const useMaps = () => useContext(MapContext);
export type RadarPoint = {
  t?: number;
  x: number;
  y: number;
  z?: number;
  angle?: number;
  name?: string;
  side?: string;
  alive?: boolean;
  trail?: RadarPoint[];
  coordinate_space?: string;
};
export function project(p: RadarPoint, map: MapInfo, space: string) {
  const c = map.calibration!;
  if (space === "radar") return [p.x * c.radarSize, p.y * c.radarSize];
  let x = (p.x - c.posX) / c.scale,
    y = (c.posY - p.y) / c.scale;
  const a = ((c.rotation_degrees || 0) * Math.PI) / 180,
    m = c.radarSize / 2;
  return a
    ? [
        m + Math.cos(a) * (x - m) - Math.sin(a) * (y - m),
        m + Math.sin(a) * (x - m) + Math.cos(a) * (y - m),
      ]
    : [x, y];
}
function onLayer(p: RadarPoint, layers: Layer[], selected: string) {
  if (layers.length < 2) return true;
  if (p.z === undefined) return false;
  return (
    layers.find(
      (l) => p.z! >= (l.min_z ?? -Infinity) && p.z! < (l.max_z ?? Infinity),
    )?.id === selected
  );
}
export function MapRadar({
  mapName,
  points = [],
  space = "world",
  caption = "",
}: {
  mapName: string;
  points?: RadarPoint[];
  space?: string;
  caption?: string;
}) {
  const maps = useMaps(),
    map = maps[mapName],
    clip = useId();
  const [names, setNames] = useState(false),
    [floor, setFloor] = useState("");
  useEffect(() => setFloor(""), [mapName]);
  const layers = map?.layers?.length
    ? map.layers
    : [{ id: "main", name: "Huvudplan", image: map?.image || null }];
  const selected = layers.find((l) => l.id === floor) || layers[0];
  if (!map?.calibration || !selected.image)
    return (
      <div className="radar-unavailable">
        <h3>{map?.name || "Karta"}</h3>
        {layers.length > 1 && (
          <div className="segmented">
            {layers.map((l) => (
              <button
                key={l.id}
                className={selected.id === l.id ? "selected" : ""}
                onClick={() => setFloor(l.id)}
              >
                {l.name}
              </button>
            ))}
          </div>
        )}
        <p>
          Radarbild saknas
          {layers.length > 1 ? ` för ${selected.name.toLowerCase()}` : ""}.
        </p>
        <small>
          Positionerna sparas. Kartbilden visas när kalibrering och
          användningsrätt är verifierade.
        </small>
      </div>
    );
  const size = map.calibration.radarSize;
  const visible = points
    .filter((p) => onLayer(p, layers, selected.id))
    .filter((p) => {
      const [x, y] = project(p, map, p.coordinate_space || space);
      return x >= 0 && y >= 0 && x <= size && y <= size;
    });
  return (
    <figure className="radar-panel">
      <div className="radar-toolbar">
        <span>{map.name}</span>
        <div className="radar-controls">
          {layers.length > 1 && (
            <select
              className="field"
              aria-label="Våningsplan"
              value={selected.id}
              onChange={(e) => setFloor(e.target.value)}
            >
              {layers.map((l) => (
                <option value={l.id} key={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
          {map.callouts.length > 0 && (
            <label>
              <input
                type="checkbox"
                checked={names}
                onChange={(e) => setNames(e.target.checked)}
              />{" "}
              Namn
            </label>
          )}
        </div>
      </div>
      <svg
        className="calibrated-radar"
        role="img"
        aria-label={`Kalibrerad radar: ${map.name}`}
        viewBox={`0 0 ${size} ${size}`}
      >
        <defs>
          <clipPath id={clip}>
            <rect width={size} height={size} />
          </clipPath>
        </defs>
        <image href={selected.image} width={size} height={size} />
        <g clipPath={`url(#${clip})`}>
          {names &&
            map.callouts
              .filter((c) => onLayer(c, layers, selected.id))
              .map((c) => (
                <g className="radar-callout" key={c.name + String(c.z)}>
                  <circle cx={c.x} cy={c.y} r="3" fill="#b0b4b8" />
                  <text
                    x={c.x}
                    y={c.y - 10}
                    textAnchor="middle"
                    fontSize="16"
                    fill="#e7e7e5"
                    stroke="#101112"
                    strokeWidth="5"
                    paintOrder="stroke"
                  >
                    {c.name}
                  </text>
                </g>
              ))}
          {visible.map((p, i) => {
            const [x, y] = project(p, map, p.coordinate_space || space);
            const color =
              p.side === "ct"
                ? "#93b7dc"
                : p.side === "t"
                  ? "#d2b388"
                  : "#b8c8bd";
            const segments: RadarPoint[][] = [];
            let segment: RadarPoint[] = [];
            for (const t of p.trail || []) {
              if (!onLayer(t, layers, selected.id)) {
                segment = [];
                continue;
              }
              const prev = segment.at(-1);
              if (
                prev &&
                t.t !== undefined &&
                prev.t !== undefined &&
                t.t - prev.t > 1500
              )
                segment = [];
              if (!segment.length) segments.push(segment);
              segment.push(t);
            }
            return (
              <g key={i}>
                <title>{p.name || "Observerad position"}</title>
                {segments.map((segment, j) => (
                  <polyline
                    key={j}
                    points={segment
                      .map((t) => project(t, map, space).join(","))
                      .join(" ")}
                    stroke={color}
                    strokeOpacity=".45"
                    strokeWidth="4"
                    fill="none"
                  />
                ))}
                <circle
                  cx={x}
                  cy={y}
                  r={p.alive === false ? 4 : 7}
                  fill={color}
                  stroke="#101112"
                  strokeWidth="2"
                />
                {p.angle !== undefined && (
                  <line
                    x1={x}
                    y1={y}
                    x2={x + Math.cos((p.angle * Math.PI) / 180) * 20}
                    y2={y - Math.sin((p.angle * Math.PI) / 180) * 20}
                    stroke={color}
                    strokeWidth="3"
                  />
                )}
                {p.name && (
                  <text
                    x={x + 10}
                    y={y + 19}
                    fontSize="14"
                    fill={color}
                    stroke="#101112"
                    strokeWidth="4"
                    paintOrder="stroke"
                  >
                    {p.name}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <figcaption>
        {caption}
        <details className="credits">
          <summary>Kartkälla och precision</summary>
          <p>
            {map.local_pack
              ? "Exakta callout-volymer och radar har extraherats från din lokala CS2-installation. Höjd och volymgränser avgör området. Spelmaterialet distribueras inte med projektet."
              : "Namngivna regioner är manuellt kalibrerade. ”Nära” och ”Mellan” anger uppskattade lägen."}
          </p>
          {!map.local_pack && map.source && (
            <a href={map.source} target="_blank" rel="noreferrer">
              Kartbild: setpos.gg · CC BY 4.0
            </a>
          )}
          {map.callout_source && (
            <>
              {" "}
              ·{" "}
              <a href={map.callout_source} target="_blank" rel="noreferrer">
                Callouts: CSbePRO · CC BY 4.0
              </a>
            </>
          )}
        </details>
      </figcaption>
    </figure>
  );
}
export function MapLibrary() {
  const maps = useMaps();
  const [selected, setSelected] = useState("de_mirage"),
    [pool, setPool] = useState("Matchmaking");
  const visible = Object.entries(maps).filter(
    ([, m]) => pool === "Alla" || m.pools?.includes(pool),
  );
  return (
    <section className="panel map-library">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Kartregistret</p>
          <h2>Esplays kartor</h2>
        </div>
        <span className="muted">
          {Object.keys(maps).length} verifierade kartor
        </span>
      </div>
      <div className="filters">
        <select
          className="field"
          aria-label="Kartpool"
          value={pool}
          onChange={(e) => {
            setPool(e.target.value);
            const first = Object.entries(maps).find(
              ([, m]) =>
                e.target.value === "Alla" || m.pools?.includes(e.target.value),
            );
            if (first) setSelected(first[0]);
          }}
        >
          {[
            "Matchmaking",
            "Rankad gather",
            "Gather",
            "Super gather",
            "Alla",
          ].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          className="field"
          aria-label="Visa karta"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {visible.map(([id, m]) => (
            <option key={id} value={id}>
              {m.name}
              {!m.image ? " · radar saknas" : ""}
            </option>
          ))}
        </select>
      </div>
      <MapRadar mapName={selected} />
      <p className="muted small">
        Poolen verifierad mot Esplays metadata 6 november 2026.{" "}
        {
          Object.values(maps).filter((m) => (m.geometry_regions || 0) > 0)
            .length
        }{" "}
        lokala kartpaket med spelgeometri är aktiva.{" "}
        {Object.values(maps).filter((m) => !m.image).length} kartor saknar
        fortfarande radarbild. Saknade kartor markeras uttryckligt.
      </p>
    </section>
  );
}
