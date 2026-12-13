import { findRepeaterPath, suggestMultiHop, type RepeaterHopExclusion } from './repeaterGraph';
import type { LinkParams, TerrainSample } from './types';

export const ALGORITHMS = [
  'auto', 'layered', 'eager', 'topological', 'astar', 'branch-bound', 'greedy',
  'beam-4', 'beam-16', 'informed-4', 'informed-16',
] as const;
export type AlgorithmId = typeof ALGORITHMS[number];

export interface ComparisonRow {
  id: AlgorithmId;
  ms: number;
  count: number | null;
  heightM: number | null;
  verdict: 'good' | 'marginal' | 'none' | 'error';
  retries: number;
  limited: boolean;
}

const strategies = {
  auto: { strategy: 'layered' },
  layered: { strategy: 'layered' },
  eager: { strategy: 'eager' },
  topological: { strategy: 'topological' },
  astar: { strategy: 'astar' },
  'branch-bound': { strategy: 'branch-bound' },
  greedy: { strategy: 'greedy' },
  'beam-4': { strategy: 'beam', beamWidth: 4 },
  'beam-16': { strategy: 'beam', beamWidth: 16 },
  'informed-4': { strategy: 'beam-informed', beamWidth: 4 },
  'informed-16': { strategy: 'beam-informed', beamWidth: 16 },
} as const satisfies Record<AlgorithmId, NonNullable<Parameters<typeof findRepeaterPath>[2]>>;

export function searchCandidates(samples: TerrainSample[], params: LinkParams, excludedHops: RepeaterHopExclusion[], id: AlgorithmId = 'auto') {
  if (id === 'auto' && !excludedHops.length) return suggestMultiHop(samples, params);
  const next = findRepeaterPath(samples, params, { ...strategies[id], excludedHops });
  return next ? [next] : [];
}

export interface SearchRequest {
  samples: TerrainSample[];
  params: LinkParams;
  excluded: RepeaterHopExclusion[];
  id: AlgorithmId;
}

// Measure in the execution context that actually runs the algorithm.
export function timedSearch({ samples, params, excluded, id }: SearchRequest) {
  const start = performance.now();
  const candidates = searchCandidates(samples, params, excluded, id);
  return { candidates, ms: performance.now() - start };
}
