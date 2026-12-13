import { expect, it } from 'vitest';
import { DEFAULT_PARAMS } from './analysis';
import { findRepeaterPath, suggestMultiHop } from './repeaterGraph';
import { analyzeRoute } from './route';
import type { TerrainSample } from './types';

const ladder = [10, 20, 45];
const ridgeProfile = (ridges: number, step: number): TerrainSample[] =>
  Array.from({ length: (ridges + 1) * step + 1 }, (_, i) => ({
    d: i * 3 / step, lat: 0, lng: i / step * 0.027,
    h: i > 0 && i < (ridges + 1) * step && i % step === 0 ? 400 : 100,
  }));

it('matches route enumeration by count, height, availability and weakest margin', () => {
  const samples = ridgeProfile(3, 4);
  for (const txPowerDbm of [13, 20, 26]) {
    const params = { ...DEFAULT_PARAMS, txPowerDbm, heightBM: 17 };
    function* combinations(start: number, count: number): Generator<number[]> {
      if (count === 0) yield [];
      else for (let i = start; i <= samples.length - 1 - count; i++) {
        for (const tail of combinations(i + 1, count - 1)) yield [i, ...tail];
      }
    }
    const feasible = [];
    for (let count = 1; count <= 4; count++) {
      for (const height of ladder) {
        for (const repeaters of combinations(1, count)) {
          const nodes = [0, ...repeaters, samples.length - 1];
          const hops = nodes.slice(1).map((j, k) => {
            const i = nodes[k];
            return samples.slice(i, j + 1).map(s => ({ ...s, d: s.d - samples[i].d }));
          });
          const route = analyzeRoute(hops, params, [params.heightAM, ...repeaters.map(() => height), params.heightBM],
            { heightSearch: false });
          if (route.verdict === 'good') feasible.push({ ...route, height, count });
        }
      }
      if (feasible.length) break;
    }
    const ref = feasible.sort((a, b) => a.height - b.height ||
      b.availabilityPct - a.availabilityPct || b.minFadeMarginDb - a.minFadeMarginDb)[0];
    for (const strategy of ['layered', 'eager', 'topological', 'astar', 'branch-bound'] as const) {
      const best = findRepeaterPath(samples, params, { strategy, maxRepeaters: 4, heightLadder: ladder });
      expect(best?.repeaters.length).toBe(ref?.count);
      expect(best?.repeaters[0]?.heightM).toBe(ref?.height);
      expect(best?.availabilityPct).toBe(ref?.availabilityPct);
      expect(best?.minFadeMarginDb).toBe(ref?.minFadeMarginDb);
    }
  }
});

it('keeps equal-hop alternatives until the strongest route is known', () => {
  const samples = ridgeProfile(0, 10);
  const params = { ...DEFAULT_PARAMS, heightAM: 30, heightBM: 30 };
  for (const strategy of ['astar', 'branch-bound'] as const) {
    const result = findRepeaterPath(samples, params, { strategy, maxRepeaters: 1 });
    expect(result?.repeaters.map(r => r.atKm)).toEqual([1.5]);
  }
});

it('honours the radio budget at the exact 15 dB boundary with unequal gains and losses', () => {
  const samples = ridgeProfile(0, 2);
  const params = { ...DEFAULT_PARAMS, gainADbi: 15, gainBDbi: 19, cableLossBDb: 1.5, marginDb: 4 };
  const loss = 32.44 + 20 * Math.log10(1.5) + 20 * Math.log10(params.freqMHz);
  params.txPowerDbm = loss + 15 + params.rxSensitivityDbm + 2 + params.marginDb - 34;
  for (const strategy of ['astar', 'branch-bound', 'beam-informed', 'greedy'] as const) {
    const route = findRepeaterPath(samples, params, { strategy });
    expect(route?.minFadeMarginDb).toBeCloseTo(15, 9);
    expect(findRepeaterPath(samples, { ...params, txPowerDbm: params.txPowerDbm - 0.001 }, { strategy })).toBeUndefined();
  }
});

it('uses up to ten repeaters in route order through the planner entry point', () => {
  const samples = ridgeProfile(10, 8);
  const params = { ...DEFAULT_PARAMS, txPowerDbm: 10 };
  expect(findRepeaterPath(samples, params, { maxRepeaters: 9 })).toBeUndefined();
  const [result] = suggestMultiHop(samples, params);
  expect(result.verdict).toBe('good');
  expect(result.repeaters.map(s => s.atKm)).toEqual(Array.from({ length: 10 }, (_, i) => 3 * (i + 1)));
  expect(result.hopKm).toHaveLength(11);
});
