import { formatAvailability } from '../core/rf';
import { routeScore } from '../core/routeObjectives';
import type { Repeater, RepeaterSuggestion } from '../core/types';
import { useI18n } from '../i18n';

interface SuggestionPanelProps {
  suggestions: RepeaterSuggestion[];
  /** The slower search off the A-B line is still running. */
  searchingOff?: boolean;
  offFailed?: boolean;
  limitedScope?: boolean;
  reoptimizing?: boolean;
  current?: { repeaters: Repeater[]; margin: number; availability: number };
  validationNote: 'limited' | 'failed' | null;
  onApply: (s: RepeaterSuggestion) => void;
  onPreview: (index: number | null) => void;
  onClose: () => void;
}

export function SuggestionPanel({ suggestions, searchingOff, offFailed, limitedScope, reoptimizing, current, validationNote, onApply, onPreview, onClose }: SuggestionPanelProps) {
  const { t } = useI18n();
  const partial = suggestions.length > 0 && suggestions.every((s) => s.verdict !== 'good');

  return (
    <section className="card" aria-labelledby="suggest-title">
      <div className="card-head">
        <h2 id="suggest-title" className="card-title">
          {t.suggest.title}
        </h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t.suggest.close} title={t.suggest.close}>
          ×
        </button>
      </div>

      {searchingOff && (
        <p className="note status" role="status">
          <span className="spinner" aria-hidden="true" /> {t.suggest.searchingOff}
        </p>
      )}
      {limitedScope && <p className="note" role="status">{t.suggest.scope}</p>}
      {validationNote && <p className="banner" role="note">{t.suggest[validationNote]}</p>}
      {offFailed && (
        <p className="banner" role="note">
          {t.suggest.offFailed}
        </p>
      )}

      {suggestions.length === 0 ? (
        !searchingOff && !validationNote && !offFailed && (
          <p className="note" role="status">
            {reoptimizing ? t.suggest.noImprovement : t.suggest.none}
          </p>
        )
      ) : (
        <>
          <p className="note">{t.suggest.intro}</p>
          {partial && (
            <p className="banner" role="note">
              {t.suggest.marginalNote}
            </p>
          )}
          <ul className="options">
            {suggestions.map((s, i) => (
              <li
                key={i}
                className="option"
                onMouseEnter={() => onPreview(i)}
                onMouseLeave={() => onPreview(null)}
                onFocus={() => onPreview(i)}
                onBlur={() => onPreview(null)}
              >
                <div className="option-head">
                  <strong>{t.suggest.option(i + 1)}</strong>
                  <span className="muted">{s.repeaters.length === 1 ? t.suggest.one : t.suggest.count(s.repeaters.length)}</span>
                  <span className={`pill pill-${s.verdict}`}>{s.verdict === 'good' ? t.suggest.good : t.suggest.marginal}</span>
                </div>
                <ul className="option-sites">
                  {s.repeaters.map((r, k) => (
                    <li key={k}>
                      <span className="badge badge-r" aria-hidden="true">
                        R{k + 1}
                      </span>
                      <span>
                        {r.offKm ? t.suggest.atOff(r.atKm.toFixed(1), r.offKm.toFixed(1), r.elevationM.toFixed(0)) : t.suggest.at(r.atKm.toFixed(1), r.elevationM.toFixed(0))} · {t.suggest.mast(r.heightM)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="muted">{t.suggest.stats(formatAvailability(s.availabilityPct), s.minFadeMarginDb.toFixed(0))}</p>
                {current && reoptimizing && (() => {
                  const before = routeScore(current.repeaters, current.margin);
                  const after = routeScore(s.repeaters, s.minFadeMarginDb);
                  const signed = (value: number, places = 0) => new Intl.NumberFormat(undefined, {
                    maximumFractionDigits: places, signDisplay: 'exceptZero',
                  }).format(value);
                  return <p className="note">{t.suggest.difference} · {signed(after.count - before.count)} × R ·
                    {' '}{signed(after.height - before.height)} m max · {signed(after.meters - before.meters)} m ·
                    {' '}{signed(after.margin - before.margin, 2)} dB · {signed(s.availabilityPct - current.availability, 8)} pp</p>;
                })()}
                <button type="button" className="btn btn-small" onClick={() => onPreview(i)}>
                  {t.suggest.preview}
                </button>
                <button type="button" className="btn btn-small" disabled={s.verdict !== 'good'} onClick={() => onApply(s)}>
                  {t.suggest.apply}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
