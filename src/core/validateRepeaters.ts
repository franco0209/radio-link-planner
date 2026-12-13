import { analyzeLink } from './analysis';
import { mergeSuggestions } from './offaxis';
import { searchCandidates } from './algorithms';
import type { RepeaterHopExclusion } from './repeaterGraph';
import { REPEATER_HEIGHT_LADDER } from './repeaters';
import { analyzeRoute, hopParams } from './route';
import type { LatLng, LinkParams, RepeaterSuggestion, TerrainSample } from './types';

type Profile = (a: LatLng, b: LatLng, signal?: AbortSignal) => Promise<TerrainSample[]>;
type Search = (excluded: RepeaterHopExclusion[]) => Promise<RepeaterSuggestion[]>;

// Match the coordinates saved in the share URL before fetching any hop.
const rounded = (p: LatLng) => ({ lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) });

/** Recheck the short list on independent hop profiles. Limit expensive graph reruns. */
export async function validateRepeaters(
  samples: TerrainSample[], params: LinkParams, profile: Profile,
  search: Search = async excluded => searchCandidates(samples, params, excluded),
  signal?: AbortSignal, maxRetries = 8,
) {
  const excluded: RepeaterHopExclusion[] = [];
  const partial: RepeaterSuggestion[] = [];
  const profiles = new Map<string, TerrainSample[]>();
  const end = samples.length - 1;
  let retries = 0;
  while (true) {
    signal?.throwIfAborted();
    const candidates = await search(excluded);
    const good: RepeaterSuggestion[] = [];
    for (const candidate of candidates) {
      const indices = [0, ...candidate.repeaters.map(r => samples.findIndex(s => s.d === r.atKm)), end];
      const heights = [params.heightAM, ...candidate.repeaters.map(r => r.heightM), params.heightBM];
      const hops: TerrainSample[][] = [];
      for (let k = 0; k < indices.length - 1; k++) {
        signal?.throwIfAborted();
        const i = indices[k], j = indices[k + 1];
        const key = i + ':' + j;
        let hop = profiles.get(key);
        if (!hop) {
          hop = await profile(rounded(samples[i]), rounded(samples[j]), signal);
          signal?.throwIfAborted();
          profiles.set(key, hop);
        }
        hops.push(hop);
      }
      const route = analyzeRoute(hops, params, heights, { heightSearch: false });
      const checked: RepeaterSuggestion = {
        repeaters: candidate.repeaters.map((r, k) => ({
          ...r, ...rounded(r), elevationM: hops[k][hops[k].length - 1].h,
        })),
        hopTerrain: hops, hopKm: route.hops.map(h => h.distanceKm),
        verdict: route.verdict, availabilityPct: route.availabilityPct, minFadeMarginDb: route.minFadeMarginDb,
      };
      if (route.verdict === 'good') good.push(checked);
      if (route.verdict === 'marginal') partial.push(checked);
      route.hops.forEach((hop, k) => {
        if (hop.verdict === 'good') return;
        const fromIndex = indices[k], toIndex = indices[k + 1];
        // A failed hop can still work with a taller mast. Test every level on the cached profile.
        for (const heightM of REPEATER_HEIGHT_LADDER) {
          const p = hopParams(params, fromIndex === 0 ? params.heightAM : heightM, toIndex === end ? params.heightBM : heightM);
          if (analyzeLink(hops[k], p, { heightSearch: false }).verdict !== 'good') {
            excluded.push({ fromIndex, toIndex, heightM });
          }
        }
      });
    }
    if (good.length) return { suggestions: mergeSuggestions(good, []), retries, limited: false };
    const canRetry = candidates.some(c => c.verdict === 'good');
    if (!canRetry || retries >= maxRetries) {
      return { suggestions: mergeSuggestions(partial, []), retries, limited: canRetry };
    }
    retries++;
  }
}
