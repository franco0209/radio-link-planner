import { useRef, useState } from "react";
import type { RouteAnalysis, TerrainSample } from "../core/types";
import { SPACING_M, terrainSource } from "../services/elevation";
import { useI18n } from "../i18n";

type Props = {
  route: RouteAnalysis;
  hops: TerrainSample[][];
  names: string[];
  flat: boolean;
};

export function ElevationDetails({ route, hops, names, flat }: Props) {
  const { lang, t } = useI18n();
  const tr = (es: string, en: string, pt: string) => ({ es, en, pt })[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const [hop, setHop] = useState<number | null>(null);
  const [point, setPoint] = useState<number | null>(null);
  const limitingHop = route.hops.reduce(
    (best, v, j) =>
      v.minClearanceRatio < route.hops[best].minClearanceRatio ? j : best,
    0,
  );
  const i = hop ?? limitingHop;
  const samples = hops[i],
    h = route.hops[i];
  const last = samples.length - 1;
  const critical = Math.max(
    0,
    samples.findIndex((s) => s.d === h.worstAtKm),
  );
  const peak = samples.reduce(
    (best, s, j) => (s.h > samples[best].h ? j : best),
    0,
  );
  const idx = point ?? critical;
  const s = samples[idx],
    p = h.profile[idx];
  const source = terrainSource(samples);
  const title = tr(
    "Perfil de elevación",
    "Elevation profile",
    "Perfil de elevação",
  );
  const label = tr("Punto", "Point", "Ponto");
  const xLabel = tr("Distancia", "Distance", "Distância");
  const yLabel = tr("Elevación", "Elevation", "Elevação");
  const gap = tr("Despeje", "Clearance", "Folga");
  const step = (h.distanceKm * 1000) / last;
  const low = Math.min(...samples.map((v) => v.h)),
    high = samples[peak].h;
  const x = (j: number) => (100 * j) / last;
  const y = (v: number) =>
    high === low ? 50 : 90 - (80 * (v - low)) / (high - low);
  const line = samples.map((v, j) => x(j) + "," + y(v.h)).join(" ");
  function download() {
    const rows = samples.map((v, j) =>
      [
        j + 1,
        v.d.toFixed(6),
        v.h.toFixed(2),
        v.lat.toFixed(6),
        v.lng.toFixed(6),
        h.profile[j].clearance.toFixed(2),
      ].join(","),
    );
    const url = URL.createObjectURL(
      new Blob(
        [
          [
            "point,distance_km,elevation_m,latitude,longitude,clearance_m",
            ...rows,
          ].join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "profile-" + names[i] + "-" + names[i + 1] + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <button
        type="button"
        className="btn elevation-open"
        onClick={() => {
          setHop(limitingHop);
          setPoint(null);
          dialog.current?.showModal();
          dialog.current?.scrollTo(0, 0);
        }}
      >
        <svg
          aria-hidden="true"
          width="22"
          height="20"
          viewBox="0 0 24 20"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1.7"
          strokeLinejoin="round"
        >
          <path d="M1 17 9 3l5 9 3-5 6 10Z M6 8l3 2 3-2" />
        </svg>
        {tr(
          "Mostrar perfil de elevación",
          "Show elevation profile",
          "Mostrar perfil de elevação",
        )}
      </button>
      <dialog
        ref={dialog}
        className="procedure elevation"
        aria-labelledby="elevation-title"
        onClose={() => setHop(null)}
      >
        <header>
          <div>
            <small>
              {flat
                ? tr("Simulación", "Simulation", "Simulação")
                : source === "remote"
                  ? "Open-Meteo · DEM 90 m"
                  : "Copernicus GLO-90 · ~90 m"}
            </small>
            <h2 id="elevation-title">{title}</h2>
          </div>
          <button
            className="btn btn-small"
            onClick={() => dialog.current?.close()}
          >
            {tr("Cerrar", "Close", "Fechar")} ×
          </button>
        </header>
        {hop !== null && (
          <div className="steps" key={i}>
            <div className="step-summary">
              <label>
                {tr("Salto", "Hop", "Salto")}{" "}
                <select
                  value={i}
                  onChange={(e) => {
                    setHop(Number(e.target.value));
                    setPoint(null);
                  }}
                >
                  {hops.map((_, j) => (
                    <option key={j} value={j}>
                      {names[j]} → {names[j + 1]}
                    </option>
                  ))}
                </select>
              </label>
              <strong>
                {h.distanceKm.toFixed(3)} km · {samples.length}{" "}
                {tr("puntos", "points", "pontos")} · Δx {step.toFixed(1)} m
              </strong>
            </div>
            {flat && <p>{t.app.flatBanner}</p>}
            <div
              className="elev-plot"
              onPointerMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                setPoint(
                  Math.max(
                    0,
                    Math.min(
                      last,
                      Math.round((last * (e.clientX - box.left)) / box.width),
                    ),
                  ),
                );
              }}
              onPointerDown={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                setPoint(
                  Math.max(
                    0,
                    Math.min(
                      last,
                      Math.round((last * (e.clientX - box.left)) / box.width),
                    ),
                  ),
                );
              }}
            >
              <svg
                width="100%"
                height="100%"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="relief" x2="0" y2="1">
                    <stop stopColor="var(--accent)" stopOpacity=".44" />
                    <stop
                      offset="1"
                      stopColor="var(--accent)"
                      stopOpacity=".05"
                    />
                  </linearGradient>
                </defs>
                <polygon
                  points={"0,100 " + line + " 100,100"}
                  fill="url(#relief)"
                />
                <polyline
                  points={line}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <i style={{ left: x(idx) + "%", height: y(s.h) + "%" }} />
              <b style={{ left: x(idx) + "%", top: y(s.h) + "%" }} />
            </div>
            <div className="elev-axis">
              <span>{names[i]} · 0 km</span>
              <span>
                {names[i + 1]} · {h.distanceKm.toFixed(3)} km
              </span>
            </div>
            <input
              aria-label={label}
              type="range"
              min={1}
              max={last + 1}
              value={idx + 1}
              onChange={(e) => setPoint(Number(e.target.value) - 1)}
            />
            <div className="elev-values">
              <strong>
                {label} {idx + 1} / {last + 1}
              </strong>
              <span>
                {s.lat.toFixed(5)}°, {s.lng.toFixed(5)}°
              </span>
              <span>
                X · {xLabel}
                <b>{s.d.toFixed(3)} km</b>
              </span>
              <span>
                Y · {yLabel}
                <b>{s.h.toFixed(1)} m</b>
              </span>
              <span>
                {gap}
                <b>{p.clearance.toFixed(1)} m</b>
              </span>
            </div>
            <div className="elev-actions">
              <button
                className="btn btn-small"
                onClick={() => setPoint(critical)}
              >
                {tr(
                  "Menor despeje relativo",
                  "Least relative clearance",
                  "Menor folga relativa",
                )}{" "}
                · {(100 * h.minClearanceRatio).toFixed(1)} %
              </button>
              {!flat && (
                <button
                  className="btn btn-small"
                  onClick={() => setPoint(peak)}
                >
                  {tr("Cota máxima", "Highest point", "Cota máxima")} ·{" "}
                  {high.toFixed(1)} m
                </button>
              )}
            </div>
            <p>
              {tr(
                "El punto crítico tiene el menor despeje en relación con el radio de la primera zona de Fresnel. El objetivo es al menos un 60 %. Un valor superior al 100 % indica que sobra espacio. Depende también de la altura de la señal y de la curvatura terrestre.",
                "The critical point has the lowest clearance relative to the first Fresnel radius. The target is at least 60%. Above 100% there is extra space. Signal height and Earth curvature also matter.",
                "O ponto crítico tem a menor folga em relação ao raio da primeira zona de Fresnel. A meta é de pelo menos 60 %. Acima de 100 % há espaço extra. A altura do sinal e a curvatura terrestre também influem.",
              )}
            </p>
            <h3>
              {tr(
                "Cómo se trazó el perfil",
                "How the profile was built",
                "Como o perfil foi traçado",
              )}
            </h3>
            {!flat && (
              <>
                <p>
                  {tr(
                    "Seguimos el arco más corto entre los sitios sobre una Tierra esférica. Dividimos la distancia en metros por",
                    "We follow the shortest arc on a spherical Earth. We divide the distance in metres by",
                    "Seguimos o arco mais curto em uma Terra esférica. Dividimos a distância em metros por",
                  )}{" "}
                  {SPACING_M}
                  {tr(
                    ", redondeamos y limitamos el resultado a entre 30 y 400 puntos, incluidos ambos extremos.",
                    ", round and limit the count to 30–400 points including both ends.",
                    ", arredondamos e limitamos a 30–400 pontos, incluindo os extremos.",
                  )}
                </p>
                {source === "local" && (
                  <p>
                    {tr(
                      "Para cada coordenada, calculamos la elevación con las cuatro celdas vecinas del modelo local, dando más peso a las más cercanas (interpolación bilineal).",
                      "At each coordinate we blend the four neighbouring cells of the local model using bilinear interpolation.",
                      "Para cada coordenada combinamos as quatro células vizinhas do modelo local por interpolação bilinear.",
                    )}
                  </p>
                )}
                <p>
                  {tr(
                    "Tomar más puntos no mejora la resolución original. El modelo puede omitir obstáculos pequeños.",
                    "More samples cannot improve the source resolution. Small obstacles may be missed.",
                    "Mais pontos não melhoram a resolução original. O modelo pode omitir obstáculos pequenos.",
                  )}
                </p>
              </>
            )}
            <strong>
              Δx = {(h.distanceKm * 1000).toFixed(1)} m / ({last + 1} − 1) ={" "}
              {step.toFixed(1)} m
            </strong>
            <p>
              {tr(
                "X se mide desde el inicio del salto. Y es la cota sobre el nivel del mar, sin antenas ni curvatura. Para calcular el despeje restamos a la altura de la señal la cota corregida por curvatura.",
                "X starts at the hop origin. Y is elevation above sea level without antennas or curvature. Clearance is signal height minus curvature-adjusted elevation.",
                "X parte da origem do salto. Y é a altitude sobre o nível do mar sem antenas nem curvatura. A folga é a altura do sinal menos a cota corrigida pela curvatura.",
              )}
            </p>
            <strong>
              {gap} = {p.los.toFixed(2)} − ({s.h.toFixed(2)} +{" "}
              {(p.ground - s.h).toFixed(2)}) ≈ {p.clearance.toFixed(2)} m
            </strong>
            <div className="elev-actions">
              <button className="btn btn-small" onClick={download}>
                {tr("Descargar puntos", "Download points", "Baixar pontos")} ↓
                CSV
              </button>
            </div>
            <details>
              <summary>
                {tr(
                  "Ver tabla de coordenadas",
                  "View coordinate table",
                  "Ver tabela de coordenadas",
                )}
              </summary>
              <div className="elev-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "#",
                        "X (km)",
                        "Y (m)",
                        "Lat °",
                        "Lon °",
                        gap + " (m)",
                      ].map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {samples.map((v, j) => (
                      <tr key={j} aria-current={idx === j}>
                        <td>{j + 1}</td>
                        <td>{v.d.toFixed(3)}</td>
                        <td>{v.h.toFixed(1)}</td>
                        <td>{v.lat.toFixed(5)}</td>
                        <td>{v.lng.toFixed(5)}</td>
                        <td>{h.profile[j].clearance.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        )}
      </dialog>
    </>
  );
}
