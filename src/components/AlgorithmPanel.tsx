import { useId } from 'react';
import { ALGORITHMS, type AlgorithmId, type ComparisonRow } from '../core/algorithms';
import { useI18n } from '../i18n';
import './AlgorithmPanel.css';

interface AlgorithmPanelProps {
  value: AlgorithmId;
  fixedSites?: boolean;
  onChange: (id: AlgorithmId) => void;
  onCompare: () => void;
  onCancel: () => void;
  busy: boolean;
  comparing: boolean;
  rows: ComparisonRow[];
}

export function AlgorithmPanel({ value, fixedSites, onChange, onCompare, onCancel, busy, comparing, rows }: AlgorithmPanelProps) {
  const { t, lang } = useI18n();
  const id = useId();
  const a = t.algorithms;
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const verdicts = { good: t.suggest.good, marginal: t.suggest.marginal, none: a.none, error: a.error };

  return (
    <section className="card algorithm-panel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="card-title">{a.title}</h2>
      <div className="algorithm-controls">
        <div className="field">
          <label htmlFor={`${id}-select`}>{a.selector}</label>
          <select
            id={`${id}-select`}
            value={value}
            onChange={event => onChange(event.currentTarget.value as AlgorithmId)}
            disabled={fixedSites || busy || comparing}
          >
            {ALGORITHMS.map(algorithm => <option key={algorithm} value={algorithm}>{a.names[algorithm]}</option>)}
          </select>
        </div>
        <button
          type="button"
          className="btn btn-small"
          onClick={comparing ? onCancel : onCompare}
          disabled={busy && !comparing}
          aria-describedby={`${id}-scope`}
        >
          {comparing ? a.cancel : a.compare}
        </button>
      </div>
      <p id={`${id}-scope`} className="hint">{fixedSites ? t.suggest.keepSites : a.scope}</p>

      <div role="status" className={comparing ? 'status hint algorithm-progress' : 'sr-only'}>
        {comparing && <span className="spinner" aria-hidden="true" />}
        {(comparing || rows.length > 0) && a.progress(rows.length, ALGORITHMS.length)}
      </div>
      {rows.length > 0 && (
        <div className="algorithm-results">
          <div className="algorithm-table-scroll" role="region" aria-label={a.results} tabIndex={0}>
            <table className="algorithm-table" aria-describedby={`${id}-timing`}>
              <caption className="sr-only">{a.results}</caption>
              <thead>
                <tr>
                  <th scope="col">{a.algorithm}</th>
                  <th scope="col">{a.verdict}</th>
                  <th scope="col">{a.masts}</th>
                  <th scope="col">{a.time}</th>
                  <th scope="col">{a.retries}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id}>
                    <th scope="row">{a.names[row.id]}</th>
                    <td>
                      <span className={`algorithm-verdict algorithm-verdict-${row.verdict}`}>{verdicts[row.verdict]}</span>
                      {row.limited && <span className="algorithm-limit">{a.limited}</span>}
                    </td>
                    <td>{row.count === null || row.heightM === null ? '—' : `${row.count} × ${number.format(row.heightM)} m`}</td>
                    <td>{row.verdict === 'error' ? '—' : row.ms < 0.1 ? `<${number.format(0.1)}` : number.format(row.ms)}</td>
                    <td>{row.verdict === 'error' ? '—' : row.retries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p id={`${id}-timing`} className="hint">{a.timing}</p>
        </div>
      )}
    </section>
  );
}
