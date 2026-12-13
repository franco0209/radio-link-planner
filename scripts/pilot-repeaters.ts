// Offline exploratory comparison. Run from the project root (see docs/INVESTIGACION.md).
import { strict as assert } from 'node:assert';
import { analyzeLink, DEFAULT_PARAMS } from '../src/core/analysis';
import { REPEATER_HEIGHT_LADDER, suggestRepeaters } from '../src/core/repeaters';
import { analyzeRoute, hopParams, seriesAvailabilityPct } from '../src/core/route';
import type { LatLng, RepeaterSuggestion, TerrainSample } from '../src/core/types';
import { terrain } from './arequipa-terrain';

const p = DEFAULT_PARAMS;
const minHopKm = 0.25;

// Only for the two-repeater stage, after ruling out a single viable site.
// Count distinct middle hops per height, with and without endpoint screening.
function screen(s: TerrainSample[]) {
  const last = s.length - 1;
  const idx = s.map((_, i) => i).filter(i => s[i].d >= minHopKm && s[last].d - s[i].d >= minHopKm);
  const hop = (i: number, j: number, a: number, b: number) =>
    analyzeLink(s.slice(i, j + 1).map(t => ({ ...t, d: t.d - s[i].d })), hopParams(p, a, b), { heightSearch: false });
  let full = 0, screened = 0;
  let best: { height: number; availability: number; margin: number } | undefined;
  for (const height of REPEATER_HEIGHT_LADDER) {
    const left = idx.map(i => hop(0, i, p.heightAM, height));
    const right = idx.map(j => hop(j, last, height, p.heightBM));
    for (let x = 0; x < idx.length; x++) {
      for (let y = x + 1; y < idx.length; y++) {
        const i = idx[x], j = idx[y];
        if (s[j].d - s[i].d < minHopKm) continue;
        full++;
        if (left[x].verdict !== 'good' || right[y].verdict !== 'good') continue;
        screened++;
        const middle = hop(i, j, height, height);
        if (middle.verdict !== 'good') continue;
        const hops = [left[x], middle, right[y]];
        const availability = seriesAvailabilityPct(hops.map(h => h.availabilityPct));
        const margin = Math.min(...hops.map(h => h.fadeMarginDb));
        if (!best || availability > best.availability || (availability === best.availability && margin > best.margin)) {
          best = { height, availability, margin };
        }
      }
    }
    if (best) break;
  }
  return { full, screened, best };
}

function score(r?: RepeaterSuggestion) {
  return r?.verdict === 'good'
    ? { height: r.repeaters[0].heightM, availability: r.availabilityPct, margin: r.minFadeMarginDb }
    : undefined;
}

// Same DSM and radio, different sampling positions, as if each hop were entered separately.
function resample(a: LatLng, b: LatLng, r?: RepeaterSuggestion) {
  if (r?.verdict !== 'good') return '';
  const points = [a, ...r.repeaters, b];
  const hops = points.slice(1).map((point, i) => terrain(points[i], point));
  const heights = [p.heightAM, ...r.repeaters.map(t => t.heightM), p.heightBM];
  return analyzeRoute(hops, p, heights, { heightSearch: false }).verdict;
}

console.log('id,latA,lngA,latB,lngB,km,samples,direct,stage,cap90_m,full_m,middle_full,middle_screened,outcome,cap90_resampled,full_resampled');
let id = 0;
for (const lat of [-16.55, -16.45, -16.35, -16.25]) {
  for (const lng of [-71.70, -71.55, -71.40, -71.25]) {
    for (const angle of [0, 45, 90, 135]) {
      const rad = angle * Math.PI / 180;
      const end = (km: number) => ({
        lat: +(lat + km * Math.cos(rad) / 111.195).toFixed(6),
        lng: +(lng + km * Math.sin(rad) / (111.195 * Math.cos(lat * Math.PI / 180))).toFixed(6),
      });
      const a = end(-9), b = end(9);
      const s = terrain(a, b);
      const direct = analyzeLink(s, p, { heightSearch: false }).verdict;
      const row = [++id, a.lat, a.lng, b.lat, b.lng, s[s.length - 1].d.toFixed(3), s.length, direct];
      if (direct !== 'blocked') {
        console.log([...row, 'skip', '', '', '', '', '', '', ''].join(','));
        continue;
      }
      const capped = suggestRepeaters(s, p, { minHopKm })[0];
      if (capped?.verdict === 'good' && capped.repeaters.length === 1) {
        const check = resample(a, b, capped);
        console.log([...row, 'single', capped.repeaters[0].heightM, capped.repeaters[0].heightM, '', '', '', check, check].join(','));
        continue;
      }
      const ref = suggestRepeaters(s, p, { minHopKm, pairCandidates: s.length })[0];
      const { full, screened, best } = screen(s);
      assert.deepEqual(best, score(ref), 'Endpoint screening disagrees with exhaustive score on case ' + id);
      const cap = score(capped);
      assert.ok(!cap || (best && best.height <= cap.height));
      const outcome = !best ? 'neither' : !cap ? 'missed' : best.height < cap.height ? 'taller'
        : best.availability !== cap.availability || best.margin !== cap.margin ? 'tie_break' : 'same';
      console.log([...row, 'pair', cap?.height ?? '', best?.height ?? '', full, screened, outcome,
        resample(a, b, capped), resample(a, b, ref)].join(','));
    }
  }
}
