import { strict as assert } from 'node:assert';
import { appendFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_PARAMS } from '../src/core/analysis';
import { findRepeaterFrontier, findRepeaterPath } from '../src/core/repeaterGraph';
import { analyzeRoute } from '../src/core/route';
import type { LatLng, RepeaterSuggestion } from '../src/core/types';
import { validateRepeaters } from '../src/core/validateRepeaters';
import { terrain } from './arequipa-terrain';
import { holdoutBenchmarkCases, repeaterBenchmarkCases } from './bench-repeater-cases';

const round = ({ lat, lng }: LatLng) => ({ lat: +lat.toFixed(5), lng: +lng.toFixed(5) });
const hopProfile = (a: LatLng, b: LatLng) => terrain(round(a), round(b));
const options = { maxRepeaters: 10, hopProfile };
const params = DEFAULT_PARAMS;
const count = (r: RepeaterSuggestion) => r.repeaters.length;
const height = (r: RepeaterSuggestion) => r.repeaters[0].heightM;
const meters = (r: RepeaterSuggestion) => count(r) * height(r);
const marginDescending = (a: RepeaterSuggestion, b: RepeaterSuggestion) => b.minFadeMarginDb - a.minFadeMarginDb;
const objectives = {
  minimum_repeaters: (a: RepeaterSuggestion, b: RepeaterSuggestion) => count(a) - count(b) || height(a) - height(b),
  minimum_height: (a: RepeaterSuggestion, b: RepeaterSuggestion) => height(a) - height(b) || count(a) - count(b),
  minimum_total_m: (a: RepeaterSuggestion, b: RepeaterSuggestion) => meters(a) - meters(b),
  maximum_margin: marginDescending,
};

const ablation = process.argv.includes('--ablation');
const holdout = process.argv.includes('--holdout');
const allCases = holdout ? holdoutBenchmarkCases() : repeaterBenchmarkCases(true).map(c => ({
  ...c, block: c.id.includes('_') ? c.id.split('_').slice(0, 3).join('_') : 'Arequipa',
}));
const shard = process.argv.find(arg => arg.startsWith('--shard='))?.split('=')[1];
const [shardIndex, shardCount] = shard?.split('/').map(Number) ?? [1, 1];
assert.ok(Number.isInteger(shardIndex) && Number.isInteger(shardCount)
  && shardIndex >= 1 && shardIndex <= shardCount, 'Use --shard=INDEX/COUNT with 1-based indices');
const cases = allCases.filter((_, i) => i % shardCount === shardIndex - 1);
const out = process.argv.find((arg, i) => i > 1 && !arg.startsWith('--'))
  ?? `node_modules/.vite/bench-pareto${holdout ? '-holdout' : ''}${ablation ? '-ablation' : ''}.csv`;
assert.ok(shardCount === 1 || process.argv.slice(2).includes(out), 'Specify a distinct output path for each shard');
const header = [
  'case', 'block', 'lat_a', 'lng_a', 'lat_b', 'lng_b', 'distance_km', 'samples',
  'objective', 'repeaters', 'height_m', 'total_m', 'worst_margin_db', 'availability_pct', 'sites_km',
  'elapsed_ms', 'edge_profiles', 'verdict',
].join(',');
writeFileSync(out, header + '\n');
console.log(`Evaluating ${cases.length} blocked links`);
let completed = 0;
let written = 0;

for (const { id, samples, block } of cases) {
  const rows: string[] = [];
  const a = samples[0], b = samples.at(-1)!;
  const check = (route: RepeaterSuggestion) => {
    const sites = [a, ...route.repeaters, b];
    const hops = sites.slice(1).map((site, i) => hopProfile(sites[i], site));
    return analyzeRoute(hops, params,
      [params.heightAM, ...route.repeaters.map(r => r.heightM), params.heightBM], { heightSearch: false });
  };
  const record = (objective: string, ms: number, profiles: number, route?: RepeaterSuggestion) => {
    if (route?.verdict === 'good') {
      const checked = check(route);
      assert.deepEqual(checked.hops.map(hop => hop.distanceKm), route.hopKm, id);
      assert.equal(checked.verdict, 'good', id);
      assert.equal(checked.minFadeMarginDb, route.minFadeMarginDb, id);
      assert.equal(checked.availabilityPct, route.availabilityPct, id);
    }
    rows.push([
      id, block, a.lat, a.lng, b.lat, b.lng, b.d, samples.length, objective,
      route && count(route), route && height(route), route && meters(route),
      route?.minFadeMarginDb, route?.availabilityPct, route?.repeaters.map(r => r.atKm).join('|'),
      ms, profiles, route?.verdict ?? 'none',
    ].join(','));
  };

  let baselineProfiles = 0;
  const baselineStart = performance.now();
  const baseline = await validateRepeaters(samples, params, async (u, v) => {
    baselineProfiles++;
    return hopProfile(u, v);
  }, async excludedHops => {
    const route = findRepeaterPath(samples, params, { maxRepeaters: 10, excludedHops });
    return route ? [route] : [];
  });
  record('current', performance.now() - baselineStart, baselineProfiles, baseline.suggestions[0]);

  const metrics = { edgesEvaluated: 0, linkAnalyses: 0, transitions: 0 };
  const start = performance.now();
  const frontier = findRepeaterFrontier(samples, params, { ...options, metrics });
  const elapsed = performance.now() - start;
  const select = (routes: RepeaterSuggestion[], compare: typeof marginDescending) => routes.toSorted((u, v) =>
    compare(u, v) || meters(u) - meters(v) || count(u) - count(v) || marginDescending(u, v))[0];
  for (const [objective, compare] of Object.entries(objectives)) {
    record(objective, elapsed, metrics.edgesEvaluated, select(frontier, compare));
  }
  if (ablation) {
    const nominalMetrics = { edgesEvaluated: 0, linkAnalyses: 0, transitions: 0 };
    const nominalStart = performance.now();
    const nominal = findRepeaterFrontier(samples, params, { maxRepeaters: options.maxRepeaters, metrics: nominalMetrics });
    const nominalMs = performance.now() - nominalStart;
    for (const objective of ['minimum_repeaters', 'minimum_total_m'] as const) {
      const validationStart = performance.now();
      const route = select(nominal, objectives[objective]);
      const checked = route && check(route);
      const checkedRoute = route && checked && {
        ...route, verdict: checked.verdict, availabilityPct: checked.availabilityPct,
        minFadeMarginDb: checked.minFadeMarginDb, hopKm: checked.hops.map(hop => hop.distanceKm),
      };
      record(`post_${objective}`, nominalMs + performance.now() - validationStart,
        route ? route.hopKm.length : 0, checkedRoute);
    }
  }
  for (const route of frontier) record('pareto', elapsed, metrics.edgesEvaluated, route);
  appendFileSync(out, rows.join('\n') + '\n');
  written += rows.length;
  completed++;
  if (completed % 50 === 0) console.log(`${completed}/${cases.length}`);
}

console.log(`Wrote ${written} rows across ${cases.length} cases to ${out}`);
