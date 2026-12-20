import { HEALTHY_FADE_MARGIN_DB, TARGET_CLEARANCE } from './analysis';
import { analyzeRoute } from './route';
import type { LinkParams, TerrainSample } from './types';

export function equipmentTrial(hops: TerrainSample[][], params: LinkParams, masts: number[]) {
  return analyzeRoute(hops, params, [params.heightAM, ...masts, params.heightBM], { heightSearch: false });
}

// Find a receiver specification, not an assumed setting of the installed radio.
// Keep the endpoints and sites, and use the smallest uniform rise tested.
export function receiverProposal(hops: TerrainSample[][], params: LinkParams, masts: number[], locks: boolean[]) {
  const movable = masts.some((_, i) => !locks[i]);
  for (let rise = 0; rise <= (movable ? 10 : 0); rise += 0.5) {
    const heights = masts.map((h, i) => (locks[i] ? h : h + rise));
    if (heights.some((h) => h > 300)) break;
    const route = equipmentTrial(hops, params, heights);
    if (route.minClearanceRatio < TARGET_CLEARANCE) continue;
    const limit = Math.floor(Math.min(...route.hops.map((h) => h.rxLevelDbm)) - HEALTHY_FADE_MARGIN_DB);
    if (limit < -130) continue;
    const next = { ...params, rxSensitivityDbm: Math.min(params.rxSensitivityDbm, limit) };
    if (equipmentTrial(hops, next, heights).verdict !== 'good') continue;
    // Remove unnecessary mast changes, checking every hop after each reduction.
    for (let i = 0; i < heights.length; i++) {
      if (heights[i] === masts[i]) continue;
      const reduced = heights.slice();
      reduced[i] = masts[i];
      if (equipmentTrial(hops, next, reduced).verdict === 'good') heights[i] = masts[i];
    }
    return { params: next, heights };
  }
  return null;
}
