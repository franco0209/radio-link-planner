import { lazy, Suspense, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { LinkParams, RouteAnalysis } from '../core/types';
import { models } from '../core/propagation';
import { earthBulgeM, wavelengthM } from '../core/rf';
import { HEALTHY_FADE_MARGIN_DB, TARGET_CLEARANCE } from '../core/analysis';
import { reasonText } from './ResultPanel';

const Eq = lazy(() => import('./Equation'));
const tex = String.raw;
const labels = {
  es: [
    'Mostrar procedimiento',
    'Cálculo de factibilidad',
    'Cerrar',
    'Salto',
    'Punto de menor despeje relativo',
    'Pérdida de propagación',
    'Potencia recibida y margen',
    'Criterio de factibilidad',
    'Ruta completa',
    'El terreno bloquea la línea de vista o el margen no es positivo.',
    'Se requiere línea de vista, despeje mínimo del 60 % y margen de al menos 15 dB para un enlace viable.',
    'ITM calcula la pérdida total a partir del perfil. Friis se muestra como referencia.',
    'Sin muestras interiores',
    'Se mantiene la evaluación geométrica del terreno.',
    'Se muestran cifras redondeadas. El cálculo usa la precisión completa.',
  ],
  en: [
    'Show calculation',
    'Link feasibility',
    'Close',
    'Hop',
    'Minimum relative clearance',
    'Path loss',
    'Received power and margin',
    'Feasibility criteria',
    'Entire route',
    'Terrain blocks line of sight or the margin is nonpositive.',
    'A good link requires line of sight, at least 60% clearance and at least 15 dB of margin.',
    'ITM computes total loss from the profile. Friis is shown for reference.',
    'No interior samples',
    'Terrain geometry is still evaluated.',
    'Displayed numbers are rounded. Calculations use full precision.',
  ],
  pt: [
    'Mostrar procedimento',
    'Cálculo de viabilidade',
    'Fechar',
    'Salto',
    'Menor folga relativa',
    'Perda de propagação',
    'Potência recebida e margem',
    'Critério de viabilidade',
    'Rota completa',
    'O terreno bloqueia a linha de visada ou a margem não é positiva.',
    'Um enlace viável exige linha de visada, folga mínima de 60% e margem de pelo menos 15 dB.',
    'ITM calcula a perda total pelo perfil. Friis aparece como referência.',
    'Sem amostras internas',
    'A geometria do terreno continua sendo avaliada.',
    'Os valores exibidos são arredondados. O cálculo usa a precisão completa.',
  ],
};
const guide = {
  es: 'H es la altura del rayo directo. Δh corrige la curvatura terrestre. C mide el espacio libre sobre el terreno y F₁ es el radio de Fresnel. Un valor negativo de C indica obstrucción.',
  en: 'H is the direct ray height. Δh accounts for Earth curvature. C is clearance above terrain and F₁ is the Fresnel radius. Negative C means obstruction.',
  pt: 'H é a altura do raio direto. Δh corrige a curvatura terrestre. C é a folga sobre o terreno e F₁ é o raio de Fresnel. C negativo indica obstrução.',
};
const num = (x: number, d = 2) => Number(x.toFixed(d)).toString();
export function Procedure({
  params: p,
  route,
  names,
}: {
  params: LinkParams;
  route: RouteAnalysis;
  names: string[];
}) {
  const { lang, t } = useI18n();
  const l = labels[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [hop, setHop] = useState(0);
  const i = Math.min(hop, route.hops.length - 1);
  const h = route.hops[i],
    model = h.modelUsed ?? 0;
  const q = h.profile.find((pt) => pt.d === h.worstAtKm) ?? h.profile[0];
  const d = h.distanceKm,
    x = q.d,
    y = d - x,
    f = p.freqMHz;
  const bulge = earthBulgeM(x, y, p.kFactor);
  const v = x * y > 0 ? -q.clearance * Math.sqrt((0.002 * d) / (wavelengthM(f) * x * y)) : 0;
  const terms = h.diffractionTerms ?? [];
  const loss = h.pathLossDb ?? h.fsplDb + h.diffractionDb;
  const a = h.profile[0].los,
    b = h.profile[h.profile.length - 1].los;
  const margin = h.fadeMarginDb;
  const x1 = num(x, 4),
    x2 = num(y, 4),
    dist = num(d, 4),
    ghz = f / 1000;
  const pct = (n: number) => (n === 100 ? '100' : num(n, 8));
  const sign = (value: number, target: number) => (value >= target ? '\\ge' : '<');
  const m = num(margin);
  const blocked = h.minClearanceRatio < 0 || margin <= 0;
  return (
    <>
      <button
        className="btn procedure-trigger"
        type="button"
        onClick={() => {
          setOpen(true);
          setHop(route.weakestHop);
          dialog.current?.showModal();
          dialog.current?.scrollTo(0, 0);
        }}
      >
        <span aria-hidden="true">ƒ(x)</span> {l[0]}
      </button>
      <dialog onClose={() => setOpen(false)} className="procedure" aria-labelledby="procedure-title" ref={dialog}>
        <header>
          <div>
            <small>
              {models[model]} · {f} MHz
            </small>
            <h2 id="procedure-title">{l[1]}</h2>
          </div>
          <button className="btn btn-small" type="button" onClick={() => dialog.current?.close()}>
            {l[2]} ×
          </button>
        </header>
        <div className="steps">
          <div className="step-summary">
            <label>
              {l[3]}{' '}
              <select value={i} onChange={(e) => setHop(Number(e.target.value))}>
                {route.hops.map((_, j) => (
                  <option key={j} value={j}>
                    {names[j]} → {names[j + 1]}
                  </option>
                ))}
              </select>
            </label>
            <strong>
              {t.result[h.verdict]} · {num(margin)} dB
            </strong>
          </div>

          {open && (
            <Suspense fallback={<p role="status">ƒ(x) …</p>}>
              <section>
                <h3>{l[4]}</h3>
                {q.fresnel > 0 ? (
                  <>
                    <p>{guide[lang]}</p>
                    <Eq
                      formula="d=d_1+d_2"
                      values={tex`\!` + x1 + ' + ' + x2}
                      result={tex`${dist}\,\mathrm{km}`}
                    />
                    <Eq
                      formula={tex`H=H_A+(H_B-H_A)\frac{d_1}{d}`}
                      values={tex`${num(a)}+(${num(b)}-${num(a)})\frac{${x1}}{${dist}}`}
                      result={tex`${num(q.los)}\,\mathrm{m}`}
                    />
                    <Eq
                      formula={tex`\Delta h=\frac{d_1 d_2}{12.742\,k}`}
                      values={tex`\frac{${x1}\cdot ${x2}}{12.742\cdot ${num(p.kFactor, 5)}}`}
                      result={tex`${num(bulge)}\,\mathrm{m}`}
                    />
                    <Eq
                      formula={tex`C=H-(h_{\mathrm{DEM}}+\Delta h)`}
                      values={tex`${num(q.los)}-(${num(q.ground - bulge)}+${num(bulge)})`}
                      result={tex`${num(q.clearance)}\,\mathrm{m}`}
                    />
                    <Eq
                      formula={tex`F_1=17.32\sqrt{\frac{d_1d_2}{f_{\mathrm{GHz}}\,d}}`}
                      values={tex`17.32\sqrt{\frac{${x1}\cdot ${x2}}{${ghz}\cdot ${dist}}}`}
                      result={tex`${num(q.fresnel)}\,\mathrm{m}`}
                    />
                    <Eq
                      formula={tex`\eta=100\frac{C}{F_1}`}
                      values={tex`100\cdot \frac{${num(q.clearance)}}{${num(q.fresnel)}}`}
                      result={tex`${num(h.minClearanceRatio * 100)}\% ${sign(h.minClearanceRatio, TARGET_CLEARANCE)} 60\%`}
                    />
                  </>
                ) : (
                  <p>{l[12]}</p>
                )}
              </section>
              <section>
                <h3>
                  {l[5]} · {models[model]}
                </h3>
                <Eq
                  formula={tex`L_0=32.44+20\log_{10}(f_{\mathrm{MHz}}\,d_{\mathrm{km}})`}
                  values={tex`32.44+20\log_{10}(${f}\cdot ${dist})`}
                  result={tex`${num(h.fsplDb)}\,\mathrm{dB}`}
                />
                {(model === 0 || model === 1) && (
                  <>
                    <Eq
                      formula={tex`\lambda=\frac{299.792458}{f_{\mathrm{MHz}}}`}
                      values={tex`\frac{299.792458}{${f}}`}
                      result={tex`${num(wavelengthM(f), 5)}\,\mathrm{m}`}
                    />
                    {model === 0 && q.fresnel > 0 && (
                      <Eq
                        formula={tex`\nu=-C\sqrt{\frac{0.002\,d}{\lambda d_1 d_2}}`}
                        values={tex`-(\,${num(q.clearance)}\,)\sqrt{\frac{0.002\cdot ${dist}}{${num(wavelengthM(f), 5)}\cdot ${x1}\cdot ${x2}}}`}
                        result={num(v, 4)}
                      />
                    )}
                    <Eq formula={tex`u=\nu-0.1,\quad z=\sqrt{1+u^2}+u`} />
                    <Eq
                      formula={tex`J(\nu)=\begin{cases}0 & \nu\le -0.78\\ 6.9+20\log_{10}z & \nu>-0.78\end{cases}`}
                      result={model === 0 ? tex`${num(h.diffractionDb)}\,\mathrm{dB}` : undefined}
                    />
                    {model === 1 && (
                      <Eq
                        formula={tex`L_{\mathrm d}=\sum_{i=1}^{${terms.length}} J(\nu_i)`}
                        values={
                          terms.length > 5
                            ? tex`${terms
                                .slice(0, 3)
                                .map((n) => num(n))
                                .join('+')}+\cdots+${num(terms[terms.length - 1])}`
                            : terms.map((n) => num(n)).join('+') || '0'
                        }
                        result={tex`${num(h.diffractionDb)}\,\mathrm{dB}`}
                      />
                    )}
                  </>
                )}
                {model === 2 && terms.length === 3 && (
                  <Eq
                    formula={tex`L_{\mathrm d}=L_b+\max(0,L_{\mathrm{sph}}-L_{\mathrm{smooth}})`}
                    values={tex`${num(terms[0])}+\max(0,${num(terms[1])}-${num(terms[2])})`}
                    result={tex`${num(h.diffractionDb)}\,\mathrm{dB}`}
                  />
                )}
                {model === 3 ? (
                  <>
                    <p>{l[11]}</p>
                    <Eq formula={tex`L=L_{\mathrm{ITM},50\%}`} result={tex`${num(loss)}\,\mathrm{dB}`} />
                  </>
                ) : model === 4 ? (
                  <p>{l[13]}</p>
                ) : (
                  <Eq
                    formula={tex`L=L_0+L_{\mathrm d}`}
                    values={tex`${num(h.fsplDb)}+${num(h.diffractionDb)}`}
                    result={tex`${num(loss)}\,\mathrm{dB}`}
                  />
                )}
                {p.model === 3 && model !== 3 && <p>ITM → Knife Edge</p>}
              </section>
              <section>
                <h3>{l[6]}</h3>
                <Eq
                  formula={tex`\mathrm{EIRP}=P_t+G_t-L_t`}
                  values={tex`${p.txPowerDbm}+${p.gainADbi}-${p.cableLossADb}`}
                  result={tex`${num(h.eirpDbm)}\,\mathrm{dBm}`}
                />
                <Eq
                  formula={tex`P_r=\mathrm{EIRP}-L-L_{\mathrm{extra}}+G_r-L_r`}
                  values={tex`${num(h.eirpDbm)}-${num(loss)}-${p.marginDb}+${p.gainBDbi}-${p.cableLossBDb}`}
                  result={tex`${num(h.rxLevelDbm)}\,\mathrm{dBm}`}
                />
                <Eq
                  formula={tex`M=P_r-P_{\mathrm{sens}}`}
                  values={tex`${num(h.rxLevelDbm)}-(${p.rxSensitivityDbm})`}
                  result={tex`${m}\,\mathrm{dB} ${sign(margin, HEALTHY_FADE_MARGIN_DB)} 15\,\mathrm{dB}`}
                />
                <p>{t.result.fadeHint}</p>
              </section>
              <section>
                <h3>{t.result.availability} · Vigants-Barnett</h3>
                {blocked ? (
                  <>
                    <p>{l[9]}</p>
                    <Eq formula="A=0" result={tex`0\%`} />
                  </>
                ) : (
                  <>
                    <Eq
                      formula={tex`p=6\cdot10^{-7} K f_{\mathrm{GHz}}d^3 10^{-M/10}`}
                      values={tex`6\cdot10^{-7}\cdot ${p.terrainFactor}\cdot ${ghz}\cdot ${dist}^3\cdot 10^{-${m}/10}`}
                    />
                    <Eq formula={tex`A=100\max(0,1-p)`} result={tex`${pct(h.availabilityPct)}\%`} />
                  </>
                )}
              </section>
              <section>
                <h3>
                  {l[7]} · {t.result[h.verdict]}
                </h3>
                <p>{l[10]}</p>
                <strong>{reasonText(t, h.reason)}</strong>
                {route.hops.length > 1 && (
                  <>
                    <p>
                      {l[8]} · {t.result[route.verdict]} · {names[route.weakestHop]} →{' '}
                      {names[route.weakestHop + 1]}
                    </p>
                    <Eq
                      formula={tex`A_{\mathrm{total}}=100\prod_{i=1}^{${route.hops.length}}\frac{A_i}{100}`}
                      result={tex`${pct(route.availabilityPct)}\%`}
                    />
                  </>
                )}
              </section>
              <p>{l[14]}</p>
            </Suspense>
          )}
        </div>
      </dialog>
    </>
  );
}
