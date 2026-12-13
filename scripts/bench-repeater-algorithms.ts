import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { analyzeLink, DEFAULT_PARAMS } from '../src/core/analysis';
import { analyzeRoute } from '../src/core/route';
import { findRepeaterPath } from '../src/core/repeaterGraph';
import type { RepeaterSuggestion } from '../src/core/types';
import { terrain } from './arequipa-terrain';

const rows = readFileSync('docs/pilot-arequipa.csv', 'utf8').trim().split(/\r?\n/).slice(1);
const cases = rows.map(row => row.split(',')).filter(row => row[7] === 'blocked')
  .map(([id, latA, lngA, latB, lngB]) => ({
    id, samples: terrain({ lat: +latA, lng: +lngA }, { lat: +latB, lng: +lngB }),
  }));
assert.equal(cases.length, 58);

const extended = process.argv.includes('--extended');
if (extended) {
  // Fixed grid independent of the Arequipa pilot. Keep every blocked direct link.
  for (const [zone, lat, lng] of [['Cusco', -13.52, -71.75], ['Lima', -12.16, -76.72], ['Loreto', -3.72, -73.32]] as const) {
    const before = cases.length;
    for (const dy of [-0.05, 0.05]) for (const dx of [-0.05, 0.05]) {
      for (const km of [12, 24]) for (const bearing of [0, 90]) {
        const endpoint = (sign: number) => ({
          lat: lat + dy + (bearing === 0 ? sign * km / (2 * 111.195) : 0),
          lng: lng + dx + (bearing === 90 ? sign * km / (2 * 111.195 * Math.cos((lat + dy) * Math.PI / 180)) : 0),
        });
        const samples = terrain(endpoint(-1), endpoint(1));
        if (analyzeLink(samples, DEFAULT_PARAMS, { heightSearch: false }).verdict === 'blocked') {
          cases.push({ id: [zone, dy, dx, km, bearing].join('_'), samples });
        }
      }
    }
    console.log(zone, cases.length - before, '/ 16');
  }
}
const methods = extended ? [
  { id: 'layered', strategy: 'layered' },
  { id: 'astar', strategy: 'astar' },
  { id: 'branch-bound', strategy: 'branch-bound' },
  { id: 'greedy', strategy: 'greedy' },
  { id: 'beam-4', strategy: 'beam', beamWidth: 4 },
  { id: 'informed-4', strategy: 'beam-informed', beamWidth: 4 },
  { id: 'beam-16', strategy: 'beam', beamWidth: 16 },
  { id: 'informed-16', strategy: 'beam-informed', beamWidth: 16 },
] as const : [
  { id: 'layered', strategy: 'layered' },
  { id: 'eager', strategy: 'eager' },
  { id: 'topological', strategy: 'topological' },
  { id: 'beam-4', strategy: 'beam', beamWidth: 4 },
  { id: 'beam-16', strategy: 'beam', beamWidth: 16 },
] as const;
function run(item: typeof cases[number], method: typeof methods[number]) {
  const metrics = { edgesEvaluated: 0, linkAnalyses: 0, transitions: 0 };
  const start = performance.now();
  const route = findRepeaterPath(item.samples, DEFAULT_PARAMS, { ...method, maxRepeaters: 10, metrics });
  return { route, ms: performance.now() - start, ...metrics };
}

function score(route?: RepeaterSuggestion) {
  return route ? [route.repeaters.length, route.repeaters[0].heightM, route.availabilityPct, route.minFadeMarginDb] as const : undefined;
}

function compare(route?: RepeaterSuggestion, reference?: RepeaterSuggestion) {
  if (!route) return reference ? 'missed' : 'same';
  assert.ok(reference, 'A heuristic found a route missed by the exact search');
  const [count, height, availability, margin] = score(route)!;
  const [refCount, refHeight, refAvailability, refMargin] = score(reference)!;
  assert.ok(count >= refCount && (count > refCount || height >= refHeight));
  if (count !== refCount) return 'more_repeaters';
  if (height !== refHeight) return 'taller';
  if (Math.abs(availability - refAvailability) > 1e-10 || Math.abs(margin - refMargin) > 1e-10) return 'score_gap';
  return 'same';
}

// Recheck the selected positions on the identical profile outside the timed section.
function verify(item: typeof cases[number], route: RepeaterSuggestion) {
  const samples = item.samples;
  const nodes = [0, ...route.repeaters.map(r => samples.findIndex(s => s.d === r.atKm)), samples.length - 1];
  const hops = nodes.slice(1).map((j, k) => {
    const i = nodes[k];
    assert.ok(j > i && samples[j].d - samples[i].d >= 0.25);
    return samples.slice(i, j + 1).map(s => ({ ...s, d: s.d - samples[i].d }));
  });
  const heights = [DEFAULT_PARAMS.heightAM, ...route.repeaters.map(r => r.heightM), DEFAULT_PARAMS.heightBM];
  const check = analyzeRoute(hops, DEFAULT_PARAMS, heights, { heightSearch: false });
  assert.equal(check.verdict, 'good');
  assert.equal(check.availabilityPct, route.availabilityPct);
  assert.equal(check.minFadeMarginDb, route.minFadeMarginDb);
  if (extended) {
    const points = [samples[0], ...route.repeaters, samples[samples.length - 1]];
    const resampled = points.slice(1).map((point, k) => terrain(points[k], point));
    return analyzeRoute(resampled, DEFAULT_PARAMS, heights, { heightSearch: false }).verdict;
  }
}

for (const method of methods) run(cases[0], method);
const output = ['case,round,position,method,samples,repeaters,height_m,availability_pct,margin_db,edges,link_analyses,transitions,ms,outcome'];
if (extended) output[0] += ',resampled';
const summary = new Map<string, { viable: number; sameScore: number; missed: number; analyses: number; times: number[] }>();
for (const [index, item] of cases.entries()) {
  const times = new Map<string, number[]>();
  const resampled = new Map<string, string>();
  for (let round = 0; round < (extended ? 3 : methods.length); round++) {
    const offset = (index + round * (extended ? 3 : 1)) % methods.length;
    const order = [...methods.slice(offset), ...methods.slice(0, offset)];
    const runs = order.map(method => ({ method, ...run(item, method) }));
    const reference = runs.find(run => run.method.id === 'layered')?.route;
    for (const [position, measured] of runs.entries()) {
      const outcome = compare(measured.route, reference);
      if (round === 0 && measured.route) resampled.set(measured.method.id, verify(item, measured.route) ?? '');
      if (!['greedy', 'beam', 'beam-informed'].includes(measured.method.strategy)) {
        assert.equal(outcome, 'same', `Case ${item.id} ${measured.method.id}`);
      }
      const region = item.id.includes('_') ? 'external' : 'Arequipa';
      const key = region + '/' + measured.method.id;
      const durations = times.get(key) ?? [];
      durations.push(measured.ms);
      times.set(key, durations);
      if (round === 0) {
        const totals = summary.get(key) ?? { viable: 0, sameScore: 0, missed: 0, analyses: 0, times: [] };
        if (measured.route) totals.viable++;
        if (reference && outcome === 'same') totals.sameScore++;
        if (outcome === 'missed') totals.missed++;
        totals.analyses += measured.linkAnalyses;
        summary.set(key, totals);
      }
      output.push([item.id, round + 1, position + 1, measured.method.id, item.samples.length,
        ...(score(measured.route) ?? ['', '', '', '']), measured.edgesEvaluated, measured.linkAnalyses,
        measured.transitions, measured.ms.toFixed(3), outcome, ...(extended ? [resampled.get(measured.method.id)] : [])].join(','));
    }
  }
  for (const [key, durations] of times) summary.get(key)!.times.push(median(durations));
}
function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}
console.table(Array.from(summary, ([method, { times, ...counts }]) => ({
  method, cases: times.length, ...counts, median_ms: median(times).toFixed(2),
})));
const file = extended ? 'node_modules/.vite/bench-extended.csv' : 'node_modules/.vite/bench-repeater-algorithms.csv';
writeFileSync(file, output.join('\n') + '\n');
console.log(process.version, process.platform, process.arch, cpus()[0]?.model);
console.log('%d comparaciones completadas. Datos en %s', output.length - 1, file);
