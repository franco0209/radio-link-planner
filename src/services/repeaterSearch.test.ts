import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_PARAMS } from '../core/analysis';
import { ALGORITHMS, timedSearch, type SearchRequest, type ComparisonRow } from '../core/algorithms';
import { compareAlgorithms, searchRepeaters } from './repeaterSearch';
import * as elevation from './elevation';
import { terrain } from '../../scripts/arequipa-terrain';

const route = terrain({ lat: -16.60723, lng: -71.75971 }, { lat: -16.49277, lng: -71.64029 });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('compares every configuration on the Arequipa four-repeater link without a worker', async () => {
  vi.stubGlobal('Worker', undefined);
  vi.spyOn(elevation, 'fetchTerrainProfile').mockImplementation(async (a, b) => terrain(a, b));
  const rows: ComparisonRow[] = [];
  await compareAlgorithms(route, DEFAULT_PARAMS, new AbortController().signal, row => rows.push(row));
  expect(rows.map(r => r.id)).toEqual(ALGORITHMS);
  for (const row of rows.slice(0, 6)) {
    expect(row).toMatchObject({ count: 4, heightM: 10, verdict: 'good' });
  }
  expect(rows.every(r => r.ms >= 0 && r.verdict !== 'error')).toBe(true);
  expect(rows.some(r => r.verdict === 'none')).toBe(true);
}, 20000);

it('uses the selected algorithm on every retry and sums worker times only', async () => {
  const ids: string[] = [];
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    terminate = terminate;
    onmessage!: (event: { data: ReturnType<typeof timedSearch> }) => void;
    postMessage(request: SearchRequest) {
      ids.push(request.id);
      this.onmessage({ data: { ...timedSearch(request), ms: 3 } });
    }
  });
  const flat = [0, 1, 2].map(d => ({ lat: 0, lng: d * 0.009, h: 0, d }));
  vi.spyOn(elevation, 'fetchTerrainProfile').mockImplementation(async (a, b) => [
    { ...a, d: 0, h: 0 }, { ...a, d: 0.5, h: 9 }, { ...b, d: 1, h: 0 },
  ]);
  const result = await searchRepeaters(flat, DEFAULT_PARAMS, new AbortController().signal, 'astar');
  expect(ids).toEqual(['astar', 'astar']);
  expect(result).toMatchObject({ retries: 1, ms: 6 });
  expect(result.suggestions[0].repeaters[0].heightM).toBe(15);
  expect(terminate).toHaveBeenCalledOnce();
});

it('keeps completed rows and stops the running worker on cancellation', async () => {
  const ctrl = new AbortController();
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    terminate = terminate;
    onmessage!: (event: { data: ReturnType<typeof timedSearch> }) => void;
    postMessage(request: SearchRequest) {
      if (request.id === 'auto') this.onmessage({ data: { candidates: [], ms: 5 } });
      else ctrl.abort();
    }
  });
  const rows: ComparisonRow[] = [];
  await compareAlgorithms(route, DEFAULT_PARAMS, ctrl.signal, row => rows.push(row));
  expect(rows.map(r => r.id)).toEqual(['auto']);
  expect(terminate).toHaveBeenCalledTimes(2);
});
