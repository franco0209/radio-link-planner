import { useState } from 'react';
import { useI18n } from '../i18n';
import { equipmentTrial, receiverProposal } from '../core/equipment';
import type { LinkParams, TerrainSample, RouteAnalysis } from '../core/types';
import { Field } from './Field';

const text = {
  es: [
    'Análisis de equipos',
    'Simula cambios en todos los saltos sin mover sitios. Los cambios se aplican solo al confirmarlos.',
    'Calcular sensibilidad necesaria',
    'Prueba hasta 10 m adicionales en los repetidores sin bloquear, en pasos de 0,5 m. Conserva las alturas de A y B.',
    'Sin solución en ese rango. Revisa el despeje, los sitios y las alturas.',
    'La configuración simulada ya cumple los criterios.',
    'Actual',
    'Propuesta',
    'Cambios',
    'Aplicar cambios',
    'Restablecer',
    'Verifica la sensibilidad a la velocidad deseada y los límites de potencia. Estos valores son requisitos simulados.',
    'Alturas y pérdidas',
    'Propuesta calculada. Revisa los cambios antes de aplicarlos.',
  ],
  en: [
    'Equipment analysis',
    'Simulate all hops without moving sites. Changes require confirmation.',
    'Calculate required sensitivity',
    'Tests up to 10 m extra on unlocked repeaters in 0.5 m steps. A and B stay at their current heights.',
    'No solution within this range. Check clearance, sites and heights.',
    'The simulated configuration already meets the criteria.',
    'Current',
    'Proposed',
    'Changes',
    'Apply changes',
    'Reset',
    'Check sensitivity at the required data rate and applicable power limits. These are simulated requirements.',
    'Heights and losses',
    'Proposal ready. Review changes before applying.',
  ],
  pt: [
    'Análise de equipamentos',
    'Simule todos os saltos sem mover locais. As alterações exigem confirmação.',
    'Calcular sensibilidade necessária',
    'Testa até 10 m adicionais nos repetidores desbloqueados em passos de 0,5 m. Mantém as alturas A e B.',
    'Sem solução nesse intervalo. Confira a folga, os locais e as alturas.',
    'A configuração simulada já atende aos critérios.',
    'Atual',
    'Proposta',
    'Alterações',
    'Aplicar alterações',
    'Restaurar',
    'Verifique a sensibilidade na velocidade desejada e os limites de potência. São requisitos simulados.',
    'Alturas e perdas',
    'Proposta calculada. Confira as alterações antes de aplicar.',
  ],
};
type Props = {
  params: LinkParams;
  hops: TerrainSample[][];
  route: RouteAnalysis;
  masts: number[];
  locks: boolean[];
  apply: (p: LinkParams, h: number[]) => void;
};
export function EquipmentPanel({ params, hops, route, masts, locks, apply }: Props) {
  const { lang, t } = useI18n();
  const l = text[lang],
    r = t.radio;
  const [draft, setDraft] = useState(params);
  const [heights, setHeights] = useState(masts);
  const [notice, setNotice] = useState('');
  const trial = equipmentTrial(hops, draft, heights);
  const fields: [keyof LinkParams, string, string, number, number][] = [
    ['rxSensitivityDbm', r.sensitivity, 'dBm', -130, 0],
    ['freqMHz', r.frequency, 'MHz', 30, 100000],
    ['txPowerDbm', r.txPower, 'dBm', -20, 60],
    ['gainADbi', r.gainA, 'dBi', 0, 60],
    ['gainBDbi', r.gainB, 'dBi', 0, 60],
    ['heightAM', r.mastA, 'm', 0, 300],
    ['heightBM', r.mastB, 'm', 0, 300],
    ['cableLossADb', r.cableA, 'dB', 0, 30],
    ['cableLossBDb', r.cableB, 'dB', 0, 30],
    ['marginDb', r.extraLosses, 'dB', 0, 60],
  ];
  const rows = fields.map(([key, label, unit, min, max]) => ({
    label,
    unit,
    min,
    max,
    before: params[key]!,
    value: draft[key]!,
    change: (v: number) => setDraft({ ...draft, [key]: v }),
  }));
  heights.forEach((value, i) => {
    if (!locks[i])
      rows.push({
        label: 'R' + (i + 1),
        unit: 'm',
        min: 0,
        max: 300,
        before: masts[i],
        value,
        change: (v) => setHeights(heights.map((h, j) => (i === j ? v : h))),
      });
  });
  const changes = rows.filter((row) => row.value !== row.before);
  const controls = rows.map(({ label, unit, min, max, value, change }) => (
    <Field
      key={label}
      {...{ label, unit, min, max, value }}
      onChange={(v) => {
        setNotice('');
        change(v);
      }}
    />
  ));
  function calculate() {
    if (trial.verdict === 'good') {
      setNotice(l[5]);
      return;
    }
    const next = receiverProposal(hops, draft, heights, locks);
    if (!next) {
      setNotice(l[4]);
      return;
    }
    setDraft(next.params);
    setHeights(next.heights);
    setNotice(l[13]);
  }
  return (
    <section className="card equipment">
      <h2 className="card-title">{l[0]}</h2>
      <p className="note">{l[1]}</p>
      <div className="equipment-grid">{controls.slice(0, 5)}</div>
      <details>
        <summary>{l[12]}</summary>
        <div className="equipment-grid">{controls.slice(5)}</div>
      </details>
      <button className="btn btn-block" onClick={calculate}>
        {l[2]}
      </button>
      <p className="note">{l[3]}</p>
      <div role="status">{notice && <p className="banner">{notice}</p>}</div>
      <table>
        <thead>
          <tr>
            <th>{l[8]}</th>
            <th>{l[6]}</th>
            <th>{l[7]}</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((row) => (
            <tr key={row.label}>
              <th>
                {row.label} ({row.unit})
              </th>
              <td>{row.before}</td>
              <td>{row.value}</td>
            </tr>
          ))}
          <tr>
            <th>{t.result.fade}</th>
            <td>{route.minFadeMarginDb.toFixed(1)} dB</td>
            <td>{trial.minFadeMarginDb.toFixed(1)} dB</td>
          </tr>
          <tr>
            <th>{t.result.fresnel}</th>
            <td>{(route.minClearanceRatio * 100).toFixed(1)} %</td>
            <td>{(trial.minClearanceRatio * 100).toFixed(1)} %</td>
          </tr>
        </tbody>
      </table>
      <strong>
        {t.result[route.verdict]} → {t.result[trial.verdict]}
      </strong>
      <p className="note">{l[11]}</p>
      <button
        className="btn btn-primary btn-block"
        disabled={!changes.length}
        onClick={() => apply(draft, heights)}
      >
        {l[9]}
      </button>
      <button
        className="btn btn-small"
        onClick={() => {
          setDraft(params);
          setHeights(masts);
          setNotice('');
        }}
      >
        {l[10]}
      </button>
    </section>
  );
}
