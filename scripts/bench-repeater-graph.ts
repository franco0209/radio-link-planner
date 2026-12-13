import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { DEFAULT_PARAMS } from '../src/core/analysis';
import { findRepeaterPath } from '../src/core/repeaterGraph';
import { suggestRepeaters } from '../src/core/repeaters';
import type { LinkParams, RepeaterSuggestion, TerrainSample } from '../src/core/types';
import { terrain } from './arequipa-terrain';

const rows = readFileSync('docs/pilot-arequipa.csv', 'utf8').trim().split(/\r?\n/).slice(1);
const results = ['group,id,samples,limit,repeaters,height_m,availability_pct,margin_db,median_ms'];
const score = (route?: RepeaterSuggestion) => route?.verdict === 'good'
  ? [route.repeaters.length, route.repeaters[0].heightM, route.availabilityPct, route.minFadeMarginDb] : [];

function run(group: string, id: string, samples: TerrainSample[], params: LinkParams, maxRepeaters: number) {
  const times: number[] = [];
  let result: RepeaterSuggestion | undefined;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    result = findRepeaterPath(samples, params, { maxRepeaters });
    times.push(performance.now() - start);
  }
  const [count, height, availability, margin] = score(result);
  results.push([group, id, samples.length, maxRepeaters, count, height, availability, margin,
    times.sort((a, b) => a - b)[1].toFixed(3)].join(','));
  return result;
}

for (const row of rows) {
  const [id, latA, lngA, latB, lngB, , , verdict] = row.split(',');
  if (verdict !== 'blocked') continue;
  const samples = terrain({ lat: +latA, lng: +lngA }, { lat: +latB, lng: +lngB });
  const reference = suggestRepeaters(samples, DEFAULT_PARAMS, { pairCandidates: samples.length })[0];
  const limited = run('arequipa', id, samples, DEFAULT_PARAMS, 2);
  assert.deepEqual(score(limited), score(reference), 'Two-repeater result differs in case ' + id);
  const extended = run('arequipa', id, samples, DEFAULT_PARAMS, 10);
  if (limited) assert.deepEqual(score(extended), score(limited));
}

for (const step of [8, 16, 32]) {
  const samples = Array.from({ length: 11 * step + 1 }, (_, i) => ({
    d: i * 3 / step, lat: 0, lng: i / step * 0.027,
    h: i > 0 && i < 11 * step && i % step === 0 ? 400 : 100,
  }));
  for (const limit of [2, 5, 10]) {
    const result = run('synthetic', 'ten-ridges', samples, { ...DEFAULT_PARAMS, txPowerDbm: 10 }, limit);
    assert.equal(result?.repeaters.length, limit === 10 ? 10 : undefined);
  }
}

const file = 'node_modules/.vite/bench-repeater-graph.csv';
writeFileSync(file, results.join('\n') + '\n');
console.log(process.version, process.platform, process.arch, cpus()[0]?.model);
console.log('Comparación con enumeración verificada en 58 trayectos. Resultados en', file);
