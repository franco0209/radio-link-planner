import type { AlgorithmId } from '../core/algorithms';
import { MAX_REPEATERS } from '../core/repeaters';
import { compareScores, dominatesScore, routeScore } from '../core/routeObjectives';
import { analyzeRoute, hopParams } from '../core/route';
import type { LatLng, LinkParams, Repeater, RepeaterSuggestion, TerrainSample } from '../core/types';
import { searchFrontier, searchRepeaters } from './repeaterSearch';

type LoadProfile = (a: LatLng, b: LatLng, signal: AbortSignal) => Promise<TerrainSample[]>;

export async function searchSegment(
  samples: TerrainSample[], params: LinkParams, algorithm: AlgorithmId, signal: AbortSignal,
) {
  const direct = analyzeRoute([samples], params, [params.heightAM, params.heightBM], { heightSearch: false });
  const candidates: RepeaterSuggestion[] = [];
  if (direct.verdict === 'good') candidates.push({
    repeaters: [], verdict: 'good', availabilityPct: direct.availabilityPct,
    minFadeMarginDb: direct.minFadeMarginDb, hopKm: [direct.totalKm], hopTerrain: [samples],
  });
  if (algorithm === 'auto') {
    const frontier = await searchFrontier(samples, params, signal);
    if (frontier) return { candidates: candidates.concat(frontier), fallback: false, limited: false };
  }
  const result = await searchRepeaters(samples, params, signal, algorithm);
  return { candidates: candidates.concat(result.suggestions), fallback: algorithm === 'auto', limited: result.limited };
}

/** Locked sites split the route into independently searchable sections. A
 * dominated prefix cannot improve after appending the same remaining sections. */
export async function searchWithAnchors(
  a: LatLng, b: LatLng, anchors: Repeater[], params: LinkParams,
  algorithm: AlgorithmId, load: LoadProfile, signal: AbortSignal,
) {
  const nodes = [{ ...a, heightM: params.heightAM }, ...anchors, { ...b, heightM: params.heightBM }];
  type Prefix = { repeaters: RepeaterSuggestion['repeaters']; hops: TerrainSample[][]; margin: number };
  let prefixes: Prefix[] = [{ repeaters: [], hops: [], margin: Infinity }];
  let limited = false, fallback = false;
  for (let i = 0; i < nodes.length - 1; i++) {
    const start = nodes[i], end = nodes[i + 1];
    const samples = await load(start, end, signal);
    signal.throwIfAborted();
    const result = await searchSegment(samples, hopParams(params, start.heightM, end.heightM), algorithm, signal);
    signal.throwIfAborted();
    limited ||= result.limited;
    fallback ||= result.fallback;
    const next: Prefix[] = [];
    for (const prefix of prefixes) for (const section of result.candidates) {
      if (section.verdict !== 'good' || !section.hopTerrain) continue;
      if (prefix.repeaters.length + section.repeaters.length + anchors.length - i > MAX_REPEATERS) continue;
      const hops = [...prefix.hops, ...section.hopTerrain];
      const repeaters = [...prefix.repeaters, ...section.repeaters];
      if (i < anchors.length) repeaters.push({ ...end, atKm: 0, elevationM: samples.at(-1)!.h });
      const margin = Math.min(prefix.margin, section.minFadeMarginDb);
      const score = routeScore(repeaters, margin);
      if (next.some(r => {
        const previous = routeScore(r.repeaters, r.margin);
        return dominatesScore(previous, score) || compareScores(previous, score, 'count') === 0;
      })) continue;
      for (let k = next.length - 1; k >= 0; k--) {
        if (dominatesScore(score, routeScore(next[k].repeaters, next[k].margin))) next.splice(k, 1);
      }
      next.push({ repeaters, hops, margin });
    }
    prefixes = next;
    if (!prefixes.length) break;
  }
  const candidates = prefixes.map(prefix => {
    const hops = prefix.hops;
    const checked = analyzeRoute(hops, params, [params.heightAM, ...prefix.repeaters.map(r => r.heightM), params.heightBM],
      { heightSearch: false });
    let distance = 0;
    const repeaters = prefix.repeaters.map((site, k) => {
      distance += checked.hops[k].distanceKm;
      return { ...site, atKm: distance };
    });
    return { hopTerrain: hops, repeaters, hopKm: checked.hops.map(h => h.distanceKm),
      availabilityPct: checked.availabilityPct, minFadeMarginDb: checked.minFadeMarginDb, verdict: checked.verdict };
  });
  return { candidates: candidates.filter(r => r.verdict === 'good'), limited, fallback };
}
