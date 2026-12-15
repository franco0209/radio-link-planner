import { expect, it } from 'vitest';
import { DEFAULT_PARAMS } from './analysis';
import { findMinimumMastPath, findRepeaterFrontier, findRepeaterPath, suggestMultiHop } from './repeaterGraph';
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

it('excludes a failed hop at its tested height while allowing it at another height', () => {
  const samples = ridgeProfile(0, 2);
  const excludedHops = [
    { fromIndex: 0, toIndex: 1, heightM: 10 },
    { fromIndex: 1, toIndex: 2, heightM: 45 },
  ];
  for (const strategy of ['layered', 'eager', 'topological', 'astar', 'branch-bound', 'beam', 'beam-informed', 'greedy'] as const) {
    const result = findRepeaterPath(samples, DEFAULT_PARAMS, { strategy, heightLadder: ladder, excludedHops });
    expect(result?.repeaters.map(r => [r.atKm, r.heightM])).toEqual([[1.5, 20]]);
    expect(findRepeaterPath(samples, DEFAULT_PARAMS, {
      strategy, heightLadder: [10, 45], excludedHops,
    })).toBeUndefined();
  }
});

it('selects a different route at the lowest height when its preferred hop is excluded', () => {
  const samples = ridgeProfile(0, 4);
  const preferred = findRepeaterPath(samples, DEFAULT_PARAMS, { heightLadder: ladder });
  expect(preferred?.repeaters.map(r => r.atKm)).toEqual([1.5]);
  const alternate = findRepeaterPath(samples, DEFAULT_PARAMS, {
    heightLadder: ladder,
    excludedHops: [{ fromIndex: 0, toIndex: 2, heightM: 10 }],
  });
  expect(alternate?.repeaters).toHaveLength(1);
  expect(alternate?.repeaters[0].heightM).toBe(10);
  expect(alternate?.repeaters[0].atKm).not.toBe(1.5);
});

it('chooses fewer repeaters even when exclusions require a taller mast', () => {
  const samples = ridgeProfile(0, 4);
  const excludedHops = [
    { fromIndex: 0, toIndex: 2, heightM: 10 },
    { fromIndex: 0, toIndex: 3, heightM: 10 },
    { fromIndex: 1, toIndex: 4, heightM: 10 },
  ];
  const lowest = findRepeaterPath(samples, DEFAULT_PARAMS, { heightLadder: [10], excludedHops });
  expect(lowest?.repeaters).toHaveLength(2);
  const fewest = findRepeaterPath(samples, DEFAULT_PARAMS, { heightLadder: ladder, excludedHops });
  expect(fewest?.repeaters.map(r => [r.atKm, r.heightM])).toEqual([[1.5, 20]]);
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
it('matches exhaustive enumeration of the Pareto frontier on fresh hop profiles', () => {
  const samples = ridgeProfile(1, 3);
  const params = { ...DEFAULT_PARAMS, heightAM: 30, heightBM: 30 };
  const profile = (a: TerrainSample, b: TerrainSample) => [
    { ...a, h: 100, d: 0 },
    { ...a, h: a.d < 3 && b.d > 3 ? 116 : 100, d: (b.d - a.d) / 2 },
    { ...b, h: 100, d: b.d - a.d },
  ];
  const end = samples.at(-1)!;
  const scores: number[][] = [];
  for (const height of ladder) {
    for (const [i, a] of samples.slice(1, -1).entries()) {
      for (const stops of [[a], ...samples.slice(i + 2, -1).map(b => [a, b])]) {
        const nodes = [samples[0], ...stops, end];
        const route = analyzeRoute(nodes.slice(1).map((b, k) => profile(nodes[k], b)), params,
          [params.heightAM, ...stops.map(() => height), params.heightBM], { heightSearch: false });
        if (route.verdict === 'good') scores.push([stops.length, height, route.minFadeMarginDb]);
      }
    }
  }
  const expected = scores.filter(([n, h, m]) => !scores.some(([otherN, otherH, otherM]) =>
    otherN <= n && otherH <= h && otherM >= m && (otherN < n || otherH < h || otherM > m)));
  const frontier = findRepeaterFrontier(samples, params, { maxRepeaters: 2, heightLadder: ladder, hopProfile: profile });
  expect(frontier.length).toBeGreaterThan(1);
  expect(new Set(frontier.map(r => [r.repeaters.length, r.repeaters[0].heightM, r.minFadeMarginDb].join(','))))
    .toEqual(new Set(expected.map(score => score.join(','))));
});

it('returns the effective repeater coordinates, elevation and hop lengths', () => {
  const samples = ridgeProfile(0, 2);
  const route = findRepeaterFrontier(samples, DEFAULT_PARAMS, {
    maxRepeaters: 1,
    hopProfile: (a, b) => [
      { ...a, lat: 0.00001, h: 101, d: 0 },
      { ...b, lat: 0.00001, h: 101, d: b.d - a.d + 0.01 },
    ],
  })[0];
  expect(route.repeaters).toMatchObject([{ lat: 0.00001, elevationM: 101, atKm: 1.5 }]);
  expect(route.hopKm).toEqual([1.51, 1.51]);
});


it('finds the same minimum-metre representative without enumerating the frontier', () => {
  const samples = ridgeProfile(2, 5);
  for (const freqMHz of [2437, 5800, 11000]) {
    const params = { ...DEFAULT_PARAMS, freqMHz };
    for (const heightLadder of [[0, 10, 20, 45], [10, 15, 30, 45]]) {
      const options = { heightLadder, maxRepeaters: 5 };
      const metres = (r: ReturnType<typeof findRepeaterFrontier>[number]) => r.repeaters.length * r.repeaters[0].heightM;
      const expected = findRepeaterFrontier(samples, params, options).sort((a, b) =>
        metres(a) - metres(b) || a.repeaters.length - b.repeaters.length || b.minFadeMarginDb - a.minFadeMarginDb)[0];
      expect(findMinimumMastPath(samples, params, options)).toEqual(expected);
    }
  }
});
