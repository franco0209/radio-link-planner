import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import { en } from '../i18n/en';
import { es } from '../i18n/es';
import { pt } from '../i18n/pt';
import { ALGORITHMS } from '../core/algorithms';
import { AlgorithmPanel } from './AlgorithmPanel';

afterEach(() => vi.unstubAllGlobals());

for (const [lang, t] of Object.entries({ en, es, pt })) {
  it('renders all choices and partial results in ' + lang, () => {
    vi.stubGlobal('window', { location: { search: '?lang=' + lang } });
    const panel = createElement(AlgorithmPanel, {
      value: 'astar', busy: true, comparing: true, onCancel: vi.fn(), onCompare: vi.fn(), onChange: vi.fn(),
      rows: [
        { id: 'astar', ms: 3, count: 4, heightM: 10, verdict: 'good', retries: 0, limited: false },
        { id: 'greedy', ms: 0, count: null, heightM: null, verdict: 'error', retries: 0, limited: false },
      ],
    });
    const html = renderToStaticMarkup(createElement(I18nProvider, { children: panel }));
    for (const id of ALGORITHMS) expect(html).toContain(t.algorithms.names[id]);
    expect(html).toContain(t.algorithms.cancel);
    expect(html).toContain(t.algorithms.progress(2, ALGORITHMS.length));
    expect(html).toContain(t.algorithms.error);
    expect(html).toContain('4 × 10 m');
    expect(html).toContain('value="astar" selected');
  });
}
