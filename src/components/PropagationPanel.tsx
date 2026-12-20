import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { LinkParams, RouteAnalysis, TerrainSample, LatLng } from '../core/types';
import { itmLoss } from '../core/itm';
import { searchRepeaters } from '../services/repeaterSearch';
import { useI18n } from '../i18n';
import { models } from '../core/propagation';
const ClimatePanel = lazy(() => import('./ClimatePanel'));
const labels = {
  es: [
    'Propagación',
    'Modelo de pérdidas',
    'Pérdida total por salto',
    'Comparar modelos',
    'Nueva búsqueda automática sobre A–B, sin fijar sitios. Posiciones desde A y margen mínimo.',
    'Sin ruta',
    'Cancelar',
    'Error',
    'Se usa Knife Edge si ITM no está disponible (1–2000 km, 20–20 000 MHz, mástiles ≥ 0,5 m).',
    'Salto',
  ],
  en: [
    'Propagation',
    'Path loss model',
    'Total path loss per hop',
    'Compare models',
    'Fresh automatic A–B search without fixed sites. Positions from A and minimum margin.',
    'No route',
    'Cancel',
    'Error',
    'Knife Edge applies if ITM is unavailable (1–2000 km, 20–20,000 MHz, masts ≥ 0.5 m).',
    'Hop',
  ],
  pt: [
    'Propagação',
    'Modelo de perdas',
    'Perda total por salto',
    'Comparar modelos',
    'Nova busca automática A–B sem locais fixos. Posições desde A e margem mínima.',
    'Sem rota',
    'Cancelar',
    'Erro',
    'Knife Edge se ITM estiver indisponível (1–2000 km, 20–20 000 MHz, mastros ≥ 0,5 m).',
    'Salto',
  ],
};

interface Props {
  params: LinkParams;
  onChange: (patch: Partial<LinkParams>) => void;
  route: RouteAnalysis | null;
  ends: [LatLng, LatLng] | null;
  load: (a: LatLng, b: LatLng, signal: AbortSignal) => Promise<TerrainSample[]>;
  design: string;
}
export function PropagationPanel({ params, onChange, route, ends, load, design }: Props) {
  const { lang } = useI18n();
  const t = labels[lang];
  const [rows, setRows] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const available = !!ends;
  useEffect(() => {
    setRows([]);
    setBusy(false);
    return () => ctrl.current?.abort();
  }, [design, available, lang]);
  async function compare() {
    if (!ends) return;
    if (busy) {
      ctrl.current?.abort();
      setBusy(false);
      return;
    }
    const controller = new AbortController();
    ctrl.current = controller;
    const { signal } = controller;
    setBusy(true);
    setRows([]);
    for (const [model, name] of models.entries()) {
      try {
        const samples = await load(...ends, signal);
        const { suggestions } = await searchRepeaters(samples, { ...params, model }, signal);
        if (signal.aborted) return;
        const best = suggestions[0];
        const result = best
          ? best.repeaters.map((r) => 'R · ' + r.atKm.toFixed(2) + ' km (' + r.heightM + ' m)').join(' → ') +
            ' · ' +
            best.minFadeMarginDb.toFixed(1) +
            ' dB'
          : t[5];
        const heights = [params.heightAM, ...(best?.repeaters.map((r) => r.heightM) ?? []), params.heightBM];
        const mixed =
          model === 3 &&
          best?.hopTerrain?.some((path, i) => itmLoss(path, heights[i], heights[i + 1], params.freqMHz) === null);
        setRows((old) => [...old, name + (mixed ? ' + Knife Edge' : '') + ' · ' + result]);
      } catch {
        if (signal.aborted) return;
        setRows((old) => [...old, name + ' · ' + t[7]]);
      }
    }
    setBusy(false);
  }
  return (
    <section className="card">
      <h2 className="card-title">{t[0]}</h2>
      <div className="field">
        <label htmlFor="propagation">{t[1]}</label>
        <select
          id="propagation"
          value={params.model ?? 0}
          onChange={(e) => onChange({ model: Number(e.target.value) })}
        >
          {models.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
      </div>
      {(params.model === 3 || busy || rows.length > 0) && <p className="note">{t[8]}</p>}
      {route && (
        <>
          <p className="note">{t[2]}</p>
          {route.hops.map((h, i) => (
            <p key={i}>
              {t[9]} {i + 1} · {models[h.modelUsed ?? 0]} · <strong>{h.pathLossDb?.toFixed(1)} dB</strong>
            </p>
          ))}
          <Suspense fallback={<p>ITU-R P.530…</p>}>
            <ClimatePanel params={params} route={route} onChange={onChange}/>
          </Suspense>
        </>
      )}
      {ends && (
        <>
          <p className="note">{t[4]}</p>
          <button className="btn btn-small" type="button" onClick={compare}>
            {busy ? t[6] : t[3]}
          </button>
          <div aria-live="polite">
            {rows.map((row) => (
              <p key={row}>{row}</p>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
