import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_PARAMS } from '../src/core/analysis';
import { findRepeaterPath } from '../src/core/repeaterGraph';
import { analyzeRoute } from '../src/core/route';
import type { LatLng, RepeaterSuggestion, TerrainSample } from '../src/core/types';
import { validateRepeaters } from '../src/core/validateRepeaters';
import { terrain } from './arequipa-terrain';
import { repeaterBenchmarkCases } from './bench-repeater-cases';

const cases = repeaterBenchmarkCases(true);
assert.equal(cases.length, 101);
const historical = new Map(readFileSync('docs/bench-extended.csv', 'utf8').trim().split(/\r?\n/).slice(1)
  .map(row => row.split(','))
  .filter(row => row[1] === '1' && row[3] === 'layered')
  .map(row => [row[0], row.at(-1)]));
assert.equal(historical.size, cases.length);

// Match the coordinate precision used when the validator requests hop profiles.
const rounded = (point: LatLng) => ({ lat: +point.lat.toFixed(5), lng: +point.lng.toFixed(5) });
function analyzeFresh(samples: TerrainSample[], route: RepeaterSuggestion, useRounded: boolean) {
  const points = [samples[0], ...route.repeaters, samples[samples.length - 1]];
  const coordinates = useRounded ? points.map(rounded) : points;
  const hops = coordinates.slice(1).map((point, k) => terrain(coordinates[k], point));
  const heights = [DEFAULT_PARAMS.heightAM, ...route.repeaters.map(r => r.heightM), DEFAULT_PARAMS.heightBM];
  return analyzeRoute(hops, DEFAULT_PARAMS, heights, { heightSearch: false });
}

function reasons(route?: ReturnType<typeof analyzeFresh>) {
  return route?.hops.flatMap((hop, k) => hop.verdict === 'good' ? [] : [`${k + 1}:${hop.reason.kind}`]).join('|');
}

function designChange(reference: RepeaterSuggestion, validated: RepeaterSuggestion) {
  const count = validated.repeaters.length;
  const originalCount = reference.repeaters.length;
  const height = validated.repeaters[0].heightM;
  const originalHeight = reference.repeaters[0].heightM;
  assert.ok(count >= originalCount && (count > originalCount || height >= originalHeight));
  if (count > originalCount) return 'more_repeaters';
  if (height > originalHeight) return 'taller';
  if (validated.repeaters.some((r, k) => r.atKm !== reference.repeaters[k].atKm)) return 'different_sites';
  return 'same_route';
}

const output = [[
  'case', 'region', 'samples', 'reference_repeaters', 'reference_height_m', 'reference_sites_km',
  'reference_unrounded', 'unrounded_failed_hops', 'reference_rounded', 'rounded_failed_hops',
  'validated', 'validated_repeaters', 'validated_height_m', 'validated_sites_km',
  'validated_availability_pct', 'validated_min_margin_db', 'retries', 'limit_reached', 'profiles', 'outcome',
].join(',')];
const originalFailures = new Map<string, number>();
let referenceCount = 0;
let roundedFailures = 0;
let validatedCount = 0;
let limitCount = 0;
let worstRetries = 0;
for (const { id, samples } of cases) {
  const region = id.includes('_') ? id.split('_')[0] : 'Arequipa';
  const graphOptions = { strategy: 'layered', maxRepeaters: 10 } as const;
  const reference = findRepeaterPath(samples, DEFAULT_PARAMS, graphOptions);
  const unroundedCheck = reference && analyzeFresh(samples, reference, false);
  const roundedCheck = reference && analyzeFresh(samples, reference, true);
  assert.equal(unroundedCheck?.verdict ?? '', historical.get(id), `${id} historical verdict`);
  if (reference) referenceCount++;
  if (roundedCheck && roundedCheck.verdict !== 'good') roundedFailures++;

  let profiles = 0;
  const result = await validateRepeaters(samples, DEFAULT_PARAMS, async (a, b) => {
    profiles++;
    return terrain(a, b);
  }, async excludedHops => {
    const candidate = excludedHops.length
      ? findRepeaterPath(samples, DEFAULT_PARAMS, { ...graphOptions, excludedHops })
      : reference;
    return candidate ? [candidate] : [];
  });
  let outcome = !reference ? 'no_reference' : result.limited ? 'retry_limit' : 'alternatives_exhausted';
  for (const suggestion of result.suggestions) {
    if (suggestion.verdict !== 'good') continue;
    const independent = analyzeFresh(samples, suggestion, true);
    assert.equal(independent.verdict, 'good', `${id} fresh hop verdict`);
    assert.equal(independent.availabilityPct, suggestion.availabilityPct, `${id} fresh availability`);
    assert.equal(independent.minFadeMarginDb, suggestion.minFadeMarginDb, `${id} fresh fade margin`);
    assert.ok(reference);
    outcome = designChange(reference, suggestion);
  }
  const suggestion = result.suggestions[0];
  if (suggestion?.verdict === 'good') validatedCount++;
  if (result.limited) limitCount++;
  worstRetries = Math.max(worstRetries, result.retries);
  if (unroundedCheck && unroundedCheck.verdict !== 'good') {
    originalFailures.set(outcome, (originalFailures.get(outcome) ?? 0) + 1);
  }
  output.push([
    id, region, samples.length, reference?.repeaters.length, reference?.repeaters[0].heightM,
    reference?.repeaters.map(r => r.atKm).join('|'), unroundedCheck?.verdict, reasons(unroundedCheck),
    roundedCheck?.verdict, reasons(roundedCheck), suggestion?.verdict ?? 'none',
    suggestion?.repeaters.length, suggestion?.repeaters[0].heightM, suggestion?.repeaters.map(r => r.atKm).join('|'),
    suggestion?.availabilityPct, suggestion?.minFadeMarginDb, result.retries, Number(result.limited), profiles, outcome,
  ].join(','));
}

const file = 'docs/bench-validation.csv';
writeFileSync(file, output.join('\n') + '\n');
console.log({ cases: cases.length, referenceCount, roundedFailures, validatedCount, limitCount, worstRetries });
console.table(Object.fromEntries(originalFailures));
console.log('%d casos completados. Datos en %s', output.length - 1, file);
