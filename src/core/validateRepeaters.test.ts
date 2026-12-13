import { expect, it, vi } from 'vitest';
import { DEFAULT_PARAMS as params } from './analysis';
import { analyzeRoute } from './route';
import type { LatLng } from './types';
import { validateRepeaters } from './validateRepeaters';

const samples = [0, 1, 2].map(d => ({ lat: 0, lng: d * 0.009001, d, h: 0 }));
const profile = (hill: number) => vi.fn(async (a: LatLng, b: LatLng) => [
  { ...a, d: 0, h: 0 },
  { lat: 0, lng: (a.lng + b.lng) / 2, d: 0.5, h: a.lng === 0 ? hill : 0 },
  { ...b, d: 1, h: 0 },
]);

it('retries a failed hop with a taller mast and reuses both rounded profiles', async () => {
  const load = profile(9);
  const { suggestions: [s], retries } = await validateRepeaters(samples, params, load);
  expect(retries).toBe(1);
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[0][1].lng).toBe(0.009);
  expect(s.repeaters[0]).toMatchObject({ heightM: 15, lng: 0.009 });
  expect(s.verdict).toBe('good');
  const check = analyzeRoute(s.hopTerrain!, params, [10, 15, 10]);
  expect(s.minFadeMarginDb).toBe(check.minFadeMarginDb);
  expect(s.availabilityPct).toBe(check.availabilityPct);
});

it('does not present a blocked route when all heights fail', async () => {
  expect(await validateRepeaters(samples, params, profile(100))).toEqual({
    suggestions: [], limited: false, retries: 1,
  });
});

it('flags a bounded search and keeps a marginal result clearly labelled', async () => {
  const result = await validateRepeaters(samples, params, profile(9), undefined, undefined, 0);
  expect(result.limited).toBe(true);
  expect(result.suggestions[0].verdict).toBe('marginal');
});

it('cancels between profiles even if the terrain provider ignores the signal', async () => {
  const ctrl = new AbortController();
  const load = vi.fn(async (a: LatLng, b: LatLng) => {
    ctrl.abort();
    return profile(0)(a, b);
  });
  await expect(validateRepeaters(samples, params, load, undefined, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(load).toHaveBeenCalledTimes(1);
});

it('does not fall back to slices when elevation retrieval fails', async () => {
  await expect(validateRepeaters(samples, params, async () => { throw new Error('offline'); })).rejects.toThrow('offline');
});
