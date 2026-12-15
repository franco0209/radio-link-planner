import { analyzeLink } from './analysis';
import { REPEATER_HEIGHT_LADDER } from './repeaters';
import { analyzeRoute, hopParams } from './route';
import type { LinkParams, Repeater, RepeaterSuggestion, TerrainSample } from './types';

export const OBJECTIVES = ['count', 'height', 'meters', 'margin', 'pareto'] as const;
export type Objective = typeof OBJECTIVES[number];
type Score = { count: number; meters: number; height: number; margin: number };

export function routeScore(repeaters: readonly Repeater[], margin: number): Score {
  return {
    count: repeaters.length, meters: repeaters.reduce((sum, r) => sum + r.heightM, 0),
    height: Math.max(0, ...repeaters.map(r => r.heightM)), margin,
  };
}

export function compareScores(a: Score, b: Score, objective: Objective) {
  const count = a.count - b.count, height = a.height - b.height;
  const meters = a.meters - b.meters, margin = b.margin - a.margin;
  if (objective === 'height') return height || meters || count || margin;
  if (objective === 'meters') return meters || count || margin || height;
  if (objective === 'margin') return margin || meters || count || height;
  return count || height || meters || margin;
}

export function dominatesScore(a: Score, b: Score) {
  return a.count <= b.count && a.height <= b.height && a.meters <= b.meters && a.margin >= b.margin
    && (a.count < b.count || a.height < b.height || a.meters < b.meters || a.margin > b.margin);
}

/** Pareto labels for heights at existing sites, grouped by the last mast height. */
export function optimizeFixedSites(
  repeaters: readonly Repeater[], hops: TerrainSample[][], params: LinkParams, locked: readonly boolean[] = [],
): RepeaterSuggestion[] {
  if (!repeaters.length || hops.length !== repeaters.length + 1) return [];
  const levels = [[params.heightAM], ...repeaters.map((r, i) =>
    locked[i] ? [r.heightM] : [...new Set([r.heightM, ...REPEATER_HEIGHT_LADDER])]), [params.heightBM]];
  type Label = Score & { heights: number[] };
  let labels = new Map<number, Label[]>([[params.heightAM, [{ count: 0, meters: 0, height: 0, margin: Infinity, heights: [] }]]]);
  for (const [i, profile] of hops.entries()) {
    const next = new Map<number, Label[]>();
    const interior = i < repeaters.length;
    for (const [from, prefixes] of labels) for (const to of levels[i + 1]) {
      const hop = analyzeLink(profile, hopParams(params, from, to), { heightSearch: false });
      if (hop.verdict !== 'good') continue;
      const candidates = next.get(to) ?? [];
      for (const prefix of prefixes) {
        const candidate = {
          count: repeaters.length, meters: prefix.meters + (interior ? to : 0),
          height: interior ? Math.max(prefix.height, to) : prefix.height,
          margin: Math.min(prefix.margin, hop.fadeMarginDb), heights: interior ? [...prefix.heights, to] : prefix.heights,
        };
        if (candidates.some(r => dominatesScore(r, candidate) ||
          (r.meters === candidate.meters && r.height === candidate.height && r.margin === candidate.margin))) continue;
        for (let j = candidates.length - 1; j >= 0; j--) if (dominatesScore(candidate, candidates[j])) candidates.splice(j, 1);
        candidates.push(candidate);
      }
      next.set(to, candidates);
    }
    labels = next;
  }
  return (labels.get(params.heightBM) ?? []).map(({ heights }) => {
    const route = analyzeRoute(hops, params, [params.heightAM, ...heights, params.heightBM], { heightSearch: false });
    let atKm = 0;
    return {
      repeaters: repeaters.map((r, i) => ({
        ...r, heightM: heights[i], elevationM: hops[i].at(-1)!.h, atKm: atKm += route.hops[i].distanceKm,
      })),
      verdict: route.verdict, availabilityPct: route.availabilityPct, minFadeMarginDb: route.minFadeMarginDb,
      hopKm: route.hops.map(h => h.distanceKm), hopTerrain: hops,
    };
  });
}
