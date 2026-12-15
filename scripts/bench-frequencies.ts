import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { analyzeLink, DEFAULT_PARAMS } from '../src/core/analysis';
import { findMinimumMastPath } from '../src/core/repeaterGraph';
import { optimizeFixedSites } from '../src/core/routeObjectives';
import { analyzeRoute } from '../src/core/route';
import { holdoutBenchmarkCases } from './bench-repeater-cases';
import { terrain } from './arequipa-terrain';

const frequencies = [2437, 5800, 11000];
const round = (p: { lat: number; lng: number }) => ({ lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) });
const [part = '1', parts = '1', output = 'node_modules/.vite/frequencies.json'] = process.argv.slice(2);
assert.ok(Number.isInteger(+part) && Number.isInteger(+parts) && +part >= 1 && +part <= +parts);
const distance = process.argv.find(arg => arg.startsWith('--distance='))?.split('=')[1];
const allCases = holdoutBenchmarkCases(false).filter(c => !distance || c.id.split('_').at(-2) === distance);
const cases = allCases.slice(Math.floor(allCases.length * (+part - 1) / +parts), Math.floor(allCases.length * +part / +parts));
const results = cases.map(({ id, block, samples }, index) => {
  const a = samples[0], b = samples.at(-1)!;
  // All frequencies share geometry and elevations within this case.
  const profiles = new Map<string, ReturnType<typeof terrain>>();
  const profile = (u: Parameters<typeof round>[0], v: Parameters<typeof round>[0]) => {
    const from = round(u), to = round(v);
    const key = `${from.lat},${from.lng}>${to.lat},${to.lng}`;
    const hit = profiles.get(key);
    if (hit) return hit;
    const result = terrain(from, to);
    profiles.set(key, result);
    return result;
  };
  const designs = frequencies.map(freqMHz => {
    const params = { ...DEFAULT_PARAMS, freqMHz };
    const direct = analyzeLink(profile(a, b), params, { heightSearch: false });
    const best = direct.verdict !== 'good' ? findMinimumMastPath(samples, params, { hopProfile: profile }) : undefined;
    const repeaters = best?.repeaters ?? (direct.verdict === 'good' ? [] : null);
    if (best && repeaters) {
      const points = [a, ...repeaters, b];
      const hops = points.slice(1).map((point, i) => profile(points[i], point));
      const checked = analyzeRoute(hops, params, [params.heightAM, ...repeaters.map(r => r.heightM), params.heightBM],
        { heightSearch: false });
      assert.equal(checked.verdict, 'good', `${id} at ${freqMHz} MHz`);
      assert.equal(checked.minFadeMarginDb, best.minFadeMarginDb);
    }
    const nominal = analyzeLink(samples, params, { heightSearch: false });
    return { freqMHz, direct: direct.verdict, nominal: nominal.verdict, repeaters };
  });
  const transitions = designs.flatMap(from => from.repeaters === null ? [] : designs.filter(to => from !== to).map(to => {
    const sites = [a, ...from.repeaters!, b];
    const hops = sites.slice(1).map((point, i) => profile(sites[i], point));
    const params = { ...DEFAULT_PARAMS, freqMHz: to.freqMHz };
    const current = analyzeRoute(hops, params, [params.heightAM, ...from.repeaters!.map(r => r.heightM), params.heightBM],
      { heightSearch: false });
    const fixed = optimizeFixedSites(from.repeaters!, hops, params)
      .sort((x, y) => x.repeaters.reduce((n, r) => n + r.heightM, 0) - y.repeaters.reduce((n, r) => n + r.heightM, 0))[0];
    return { from: from.freqMHz, to: to.freqMHz, verdict: current.verdict, fixed: fixed?.repeaters.map(r => r.heightM) ?? null };

  }));
  if ((index + 1) % 20 === 0) console.log(`${index + 1}/${cases.length}`);
  return { id, block, a: round(a), b: round(b), designs, transitions };
});
writeFileSync(output, JSON.stringify(results));
console.log(results.length, output);
