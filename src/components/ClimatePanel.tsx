import { useI18n } from '../i18n';
import type { LinkParams, RouteAnalysis } from '../core/types';
import { climateAt } from '../core/climate';
import { rainLoss } from '../core/rain';
import { worstMonth } from '../core/propagation';
import { Field } from './Field';

const copy = {
  es: [
    'Lluvia y multitrayecto',
    'Mapas regionales por salto. Usa 0 para cálculo automático o ingresa valores para toda la ruta.',
    'Excedencia anual de lluvia',
    'Salto',
    'Lluvia',
    'Margen restante',
    'Desvanecimiento profundo · peor mes',
    'Sin datos regionales. Ingresa K y R₀.₀₁.',
    'Estimación separada del presupuesto y la disponibilidad anual. Evita incluir lluvia en las pérdidas manuales al interpretar el margen restante.',
    'Polarización vertical',
  ],
  en: [
    'Rain and multipath',
    'Regional maps per hop. Use 0 for automatic values or enter overrides for the entire route.',
    'Annual rain exceedance',
    'Hop',
    'Rain',
    'Remaining margin',
    'Deep fading · worst month',
    'Outside regional maps. Enter K and R₀.₀₁.',
    'Separate from the budget and annual availability. Exclude rain from manual losses when interpreting remaining margin.',
    'Vertical polarization',
  ],
  pt: [
    'Chuva e multipercurso',
    'Mapas regionais por salto. Use 0 para cálculo automático ou informe valores para toda a rota.',
    'Excedência anual de chuva',
    'Salto',
    'Chuva',
    'Margem restante',
    'Desvanecimento profundo · pior mês',
    'Sem dados regionais. Informe K e R₀.₀₁.',
    'Estimativa separada do orçamento e da disponibilidade anual. Exclua a chuva das perdas manuais ao interpretar a margem restante.',
    'Polarização vertical',
  ],
};

export default function ClimatePanel({
  params,
  route,
  onChange,
}: {
  params: LinkParams;
  route: RouteAnalysis;
  onChange: (p: Partial<LinkParams>) => void;
}) {
  const { lang } = useI18n();
  const t = copy[lang];
  const f = params.freqMHz / 1000;
  return (
    <details className="climate">
      <summary>
        <span className="climate-icon" aria-hidden="true">
          <svg width="23" height="23" viewBox="0 0 24 24">
            <path d="M5 14a4 4 0 0 1 .7-7.85A6.5 6.5 0 0 1 18 8a3.5 3.5 0 0 1 1 6.85M9 13l-2 4m6-4-3 7m7-7-2 4" />
          </svg>
        </span>
        <span className="climate-title">{t[0]}<small>ITU-R P.530-17</small></span>
        <svg className="climate-arrow" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <p className="note">{t[1]}</p>
      <Field label="K · P.530" min={0} max={1} value={params.geoK ?? 0} onChange={(geoK) => onChange({ geoK })} />
      <Field
        label="R₀.₀₁ · P.837-7"
        min={0}
        max={1000}
        unit="mm/h"
        value={params.rainRate ?? 0}
        onChange={(rainRate) => onChange({ rainRate })}
      />
      <Field
        label={t[2]}
        min={0.001}
        max={1}
        unit="%"
        value={params.rainPct ?? 0.01}
        onChange={(rainPct) => onChange({ rainPct })}
      />
      {route.hops.map((h, i) => {
        const c = h.midpoint && climateAt(h.midpoint);
        const rate = params.rainRate || c?.rate;
        const k = params.geoK || c?.k;
        const a = h.profile[0].los,
          b = h.profile[h.profile.length - 1].los;
        const rain = rate ? rainLoss(h.distanceKm, f, b - a, rate, params.rainPct) : null;
        const pw =
          k &&
          h.minClearanceRatio >= 0 &&
          h.fadeMarginDb >= 15 &&
          h.distanceKm >= 5 &&
          f >= 15 / h.distanceKm &&
          f <= 45
            ? worstMonth(h.distanceKm, f, a, b, h.fadeMarginDb, k)
            : null;
        return (
          <div key={i}>
            <strong>
              {t[3]} {i + 1}
            </strong>
            {!c && (!rate || !k) && <p>{t[7]}</p>}
            <p>
              K {k?.toPrecision(4) ?? '—'} · R₀.₀₁ {rate?.toFixed(2) ?? '—'} mm/h
            </p>
            <p>
              {t[4]} · {rain === null ? '—' : rain.toFixed(3) + ' dB'}
            </p>
            <p>
              {t[5]} · <strong>{rain === null ? '—' : (h.fadeMarginDb - rain).toFixed(2) + ' dB'}</strong>
            </p>
            <p>
              {t[6]} · {pw === null ? '—' : pw.toPrecision(3) + ' %'}
            </p>
          </div>
        );
      })}
      <p className="note">{t[9]} · P.838-3 · 1–100 GHz · ≤ 60 km</p>
      <p className="note">{t[6]} · LOS · ≥ 5 km · ≥ 15 dB · 15/d ≤ f ≤ 45 GHz</p>
      <p className="note">{t[8]}</p>
    </details>
  );
}
