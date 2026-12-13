import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { DEFAULT_PARAMS } from '../src/core/analysis';
import { suggestRepeaters } from '../src/core/repeaters';
import { terrain } from './arequipa-terrain';

// Fixed pilot cohort. Do not select cases based on the algorithm under test.
const [header, ...rows] = readFileSync('docs/pilot-arequipa.csv', 'utf8').trim().split(/\r?\n/);
assert.equal(header.split(',').slice(0, 9).join(','), 'id,latA,lngA,latB,lngB,km,samples,direct,stage');
const cases = rows.map(line => line.split(',')).filter(row => row[8] === 'pair')
  .map(([id, latA, lngA, latB, lngB]) => ({
    id, samples: terrain({ lat: +latA, lng: +lngA }, { lat: +latB, lng: +lngB }),
  }));
assert.equal(cases.length, 45);

const methods = ['cap90', 'full', 'screened'] as const;
type Method = typeof methods[number];
const measure = ({ samples }: typeof cases[number], method: Method) => {
  const opts = { pairCandidates: method === 'cap90' ? 90 : samples.length, screenPairs: method === 'screened' };
  const start = performance.now();
  const result = suggestRepeaters(samples, DEFAULT_PARAMS, opts);
  return { result, ms: performance.now() - start };
};

const output = ['id,round,order,cap90_ms,full_ms,screened_ms,full_verdict,full_count'];
const medians: Record<Method, number[]> = { cap90: [], full: [], screened: [] };
for (const method of methods) measure(cases[0], method);
for (const [index, item] of cases.entries()) {
  const times: Record<Method, number[]> = { cap90: [], full: [], screened: [] };
  for (let round = 0; round < 3; round++) {
    const offset = (round + index) % methods.length;
    const order = [...methods.slice(offset), ...methods.slice(0, offset)];
    const runs = Object.fromEntries(order.map(m => [m, measure(item, m)])) as Record<Method, ReturnType<typeof measure>>;
    assert.deepEqual(runs.screened.result, runs.full.result, 'Mismatch in case ' + item.id);
    for (const m of methods) times[m].push(runs[m].ms);
    const ref = runs.full.result;
    output.push([item.id, round + 1, order.join('/'), ...methods.map(m => runs[m].ms.toFixed(4)),
      ref[0]?.verdict ?? 'none', ref.length].join(','));
  }
  for (const m of methods) medians[m].push(times[m].sort((a, b) => a - b)[1]);
}
const file = 'node_modules/.vite/bench-repeaters.csv';
writeFileSync(file, output.join('\n') + '\n');
console.log(process.version, process.platform, process.arch, cpus()[0]?.model);
console.log('Coincidencia completa con enumeración en %d casos. Datos en %s', cases.length, file);
for (const m of methods) {
  const sorted = [...medians[m]].sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1].toFixed(2);
  console.log(m, 'p50 (ms)', percentile(0.5), 'p95 (ms)', percentile(0.95));
}
for (const m of ['cap90', 'full'] as const) {
  const ratios = medians[m].map((v, i) => v / medians.screened[i]).sort((a, b) => a - b);
  console.log(m, '/ screened, mediana de razones pareadas', ratios[Math.floor(ratios.length / 2)].toFixed(2));
}
