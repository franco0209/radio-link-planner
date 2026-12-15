import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_PARAMS } from '../core/analysis';
import { MAX_REPEATERS } from '../core/repeaters';
import type { LatLng } from '../core/types';
import { searchWithAnchors } from './designSearch';
import * as search from './repeaterSearch';

const point = (i: number) => ({ lat: 0, lng: i / 100, heightM: 15 + i });
const load = async (a: LatLng, b: LatLng) => [{ ...a, h: 0, d: 0 }, { ...b, h: 0, d: 1 }];

afterEach(() => { vi.restoreAllMocks(); });

it('uses each locked mast as the end and start of adjacent searches and respects the route limit', async () => {
  const anchors = Array.from({ length: MAX_REPEATERS }, (_, i) => point(i + 1));
  const frontier = vi.spyOn(search, 'searchFrontier').mockImplementation(async samples => {
    const site = { lat: 0, lng: samples[0].lng + .005, heightM: 10, atKm: .5, elevationM: 0 };
    return [{
      repeaters: [site], verdict: 'good', hopKm: [.5, .5], minFadeMarginDb: 40, availabilityPct: 100,
      hopTerrain: [await load(samples[0], site), await load(site, samples[1])],
    }];
  });
  const result = await searchWithAnchors(point(0), point(11), anchors, DEFAULT_PARAMS,
    'auto', load, new AbortController().signal);
  expect(result.candidates).toHaveLength(1);
  expect(result.candidates[0].repeaters).toMatchObject(anchors);
  expect(result.candidates[0].hopKm).toHaveLength(11);
  expect(frontier.mock.calls.map(([, p]) => p.heightAM)).toEqual([10, ...anchors.map(r => r.heightM)]);
  expect(frontier.mock.calls.map(([, p]) => p.heightBM)).toEqual([...anchors.map(r => r.heightM), 10]);
});

it('stops between locked sites when a new edit cancels the search', async () => {
  const ctrl = new AbortController();
  const frontier = vi.spyOn(search, 'searchFrontier').mockImplementation(async () => {
    ctrl.abort();
    return [];
  });
  await expect(searchWithAnchors(point(0), point(3), [point(1), point(2)], DEFAULT_PARAMS,
    'auto', load, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(frontier).toHaveBeenCalledOnce();
});
