import { analyzeLink, HEALTHY_FADE_MARGIN_DB } from './analysis';
import { MAX_REPEATERS, REPEATER_HEIGHT_LADDER, suggestRepeaters } from './repeaters';
import { freeSpaceLossDb } from './rf';
import { hopParams } from './route';
import type { LinkParams, RepeaterSuggestion, TerrainSample } from './types';

interface Edge {
  firstHeight: number;
  distanceKm: number;
  endpoint: TerrainSample;
  availability: number;
  margin: number;
}

interface Path {
  site: number;
  previous?: Path;
  incoming?: Edge;
  hops: number;
  availability: number;
  margin: number;
}

export interface GraphSearchMetrics {
  edgesEvaluated: number;
  linkAnalyses: number;
  transitions: number;
}

export interface RepeaterHopExclusion {
  /** Indices into the A–B terrain profile, in route order. */
  fromIndex: number;
  toIndex: number;
  /** Common repeater mast height rejected by the hop validation, in metres. */
  heightM: number;
}

interface GraphSearchOptions {
  maxRepeaters?: number;
  minHopKm?: number;
  heightLadder?: readonly number[];
  strategy?: 'layered' | 'eager' | 'topological' | 'beam' | 'astar' | 'greedy' | 'beam-informed' | 'branch-bound';
  beamWidth?: number;
  metrics?: GraphSearchMetrics;
  excludedHops?: readonly RepeaterHopExclusion[];
}

const comparePaths = (a: Path, b: Path) =>
  a.hops - b.hops || b.availability - a.availability || b.margin - a.margin;

function freeSpaceReachKm(p: LinkParams): number {
  if (p.model === 3) return Infinity; // ITM provides total basic transmission loss.
  // Both gains and all fixed losses apply to every hop. Diffraction can only
  // reduce reach. Round the budget upward to allow for floating-point error.
  const lossBudgetDb = p.txPowerDbm + p.gainADbi - p.cableLossADb - p.marginDb
    + p.gainBDbi - p.cableLossBDb - p.rxSensitivityDbm - HEALTHY_FADE_MARGIN_DB + 1e-9;
  const reach = 10 ** ((lossBudgetDb - freeSpaceLossDb(1, p.freqMHz)) / 20);
  return reach > 0 ? reach : Infinity;
}

function dominates(a: Path, b: Path): boolean {
  // A suffix can make two different availabilities equal after multiplication.
  // Keep equal-hop prefixes that trade availability for weakest-hop margin.
  return a.hops < b.hops || (a.hops === b.hops && a.availability >= b.availability && a.margin >= b.margin);
}

function rememberPrefix(paths: Map<number, Path[]>, candidate: Path): boolean {
  const prefixes = paths.get(candidate.site) ?? [];
  if (prefixes.some(path => dominates(path, candidate))) return false;
  paths.set(candidate.site, [...prefixes.filter(path => !dominates(candidate, path)), candidate]);
  return true;
}

interface FrontierOptions extends Pick<GraphSearchOptions, 'maxRepeaters' | 'minHopKm' | 'heightLadder' | 'metrics'> {
  /** Optionally evaluate every edge on a fresh terrain profile. */
  hopProfile?: (from: TerrainSample, to: TerrainSample) => TerrainSample[];
}

/** Best viable route on the sampled A–B line, with a common repeater mast height. */
export function findRepeaterPath(
  samples: TerrainSample[], params: LinkParams, options?: GraphSearchOptions,
): RepeaterSuggestion | undefined {
  return searchGraph(samples, params, options)[0];
}

/** One representative per non-dominated (count, common height, weakest margin). */
export function findRepeaterFrontier(samples: TerrainSample[], params: LinkParams, options?: FrontierOptions) {
  return searchGraph(samples, params, options, 'frontier');
}

/** Minimum total mast metres with common height, then count and weakest margin. */
export function findMinimumMastPath(
  samples: TerrainSample[], params: LinkParams, options?: FrontierOptions,
): RepeaterSuggestion | undefined {
  return searchGraph(samples, params, options, 'meters')[0];
}

function searchGraph(
  samples: TerrainSample[],
  params: LinkParams,
  { maxRepeaters = MAX_REPEATERS, minHopKm = 0.25, heightLadder = REPEATER_HEIGHT_LADDER,
    strategy = 'layered', beamWidth = 8, metrics, excludedHops = [], hopProfile }: GraphSearchOptions & FrontierOptions = {},
  mode: 'default' | 'frontier' | 'meters' = 'default',
): RepeaterSuggestion[] {
  if (samples.length < 3 || maxRepeaters < 1) return [];
  const end = samples.length - 1;
  const spacing = Math.max(0, minHopKm);
  const sites = [0];
  for (let i = 1; i < end; i++) {
    if (samples[i].d >= spacing && samples[end].d - samples[i].d >= spacing) sites.push(i);
  }
  sites.push(end);
  const ladder = [...new Set(heightLadder)].filter(h => Number.isFinite(h) && h >= 0).sort((a, b) => a - b);
  if (!ladder.length) return [];
  if ((strategy === 'beam' || strategy === 'beam-informed') && (!Number.isInteger(beamWidth) || beamWidth < 1)) {
    throw new RangeError('beamWidth must be a positive integer');
  }
  const edgeKey = (i: number, j: number) => i * samples.length + j;
  const excludedByHeight = new Map<number, Set<number>>();
  for (const { fromIndex, toIndex, heightM } of excludedHops) {
    if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)
      || fromIndex < 0 || toIndex >= samples.length || fromIndex >= toIndex) continue;
    const keys = excludedByHeight.get(heightM) ?? new Set<number>();
    keys.add(edgeKey(fromIndex, toIndex));
    excludedByHeight.set(heightM, keys);
  }
  const edges = new Map<number, Edge | null>();
  const eligible = (i: number, j: number) => {
    const km = samples[j].d - samples[i].d;
    return j > i && !(i === 0 && j === end) && km > 0 && km >= spacing;
  };
  const edge = (i: number, j: number) => {
    const key = edgeKey(i, j);
    if (!edges.has(key)) {
      if (metrics) metrics.edgesEvaluated++;
      const d0 = samples[i].d;
      const profile = hopProfile?.(samples[i], samples[j]) ?? samples.slice(i, j + 1).map(s => ({ ...s, d: s.d - d0 }));
      const evaluate = (h: number) => {
        if (metrics) metrics.linkAnalyses++;
        return analyzeLink(profile, hopParams(params, i === 0 ? params.heightAM : h, j === end ? params.heightBM : h),
          { heightSearch: false });
      };
      let high = ladder.length - 1;
      const highest = evaluate(ladder[high]);
      if (highest.verdict !== 'good') {
        edges.set(key, null);
        return null;
      }
      // With the current link model, feasibility is monotone in height. All
      // viable heights have zero knife-edge loss and identical link metrics.
      let low = 0;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (evaluate(ladder[mid]).verdict === 'good') high = mid;
        else low = mid + 1;
      }
      edges.set(key, {
        firstHeight: low, availability: highest.availabilityPct / 100, margin: highest.fadeMarginDb,
        distanceKm: highest.distanceKm, endpoint: hopProfile ? profile[profile.length - 1] : samples[j],
      });
    }
    return edges.get(key);
  };

  const viableEdge = (i: number, j: number, level: number) => {
    if (!eligible(i, j)) return;
    if (metrics) metrics.transitions++;
    // A validation failure applies only at the tested mast height. The
    // cached minimum height still reflects viability on the original profile.
    if (excludedByHeight.get(ladder[level])?.has(edgeKey(i, j))) return;
    const link = edge(i, j);
    if (link && link.firstHeight <= level) return link;
  };

  const start: Path = { site: 0, hops: 0, availability: 1, margin: Infinity };
  const extend = (path: Path, j: number, level: number): Path | undefined => {
    const link = viableEdge(path.site, j, level);
    if (!link) return;
    return {
      site: j, previous: path, incoming: link, hops: path.hops + 1,
      availability: path.availability * link.availability, margin: Math.min(path.margin, link.margin),
    };
  };
  const keepBest = (path: Path, j: number, level: number, destination: Map<number, Path>) => {
    const candidate = extend(path, j, level);
    if (!candidate) return;
    const incumbent = destination.get(j);
    if (!incumbent || comparePaths(candidate, incumbent) < 0) destination.set(j, candidate);
  };

  if (strategy === 'eager') {
    for (const i of sites) for (const j of sites) if (eligible(i, j)) edge(i, j);
  }

  const maxHopKm = freeSpaceReachKm(params);
  const remainingHops: number[] = [];
  for (const i of sites) {
    remainingHops[i] = i === end ? 0 :
      Math.max(i === 0 ? 2 : 1, Math.ceil((samples[end].d - samples[i].d) / maxHopKm));
  }
  const farthestFirst = strategy === 'greedy'
    ? [...sites].sort((a, b) => samples[b].d - samples[a].d || b - a)
    : [];

  const searchAStar = (level: number, limit: number) => {
    const paths = new Map([[0, [start]]]);
    // The priority is an integer bounded by the hop limit, so use one bucket
    // for each possible sum of hops used and estimated hops remaining.
    const open: Path[][] = Array.from({ length: limit + 1 }, () => []);
    let priority = remainingHops[0];
    if (priority > limit) return;
    open[priority].push(start);
    let best: Path | undefined;
    while (priority <= (best?.hops ?? limit)) {
      const path = open[priority].pop();
      if (!path) {
        priority++;
        continue;
      }
      if (!paths.get(path.site)?.includes(path)) continue;
      for (const j of sites) {
        const estimated = path.hops + 1 + remainingHops[j];
        if (estimated > (best?.hops ?? limit) || samples[j].d - samples[path.site].d > maxHopKm) continue;
        const candidate = extend(path, j, level);
        if (!candidate) continue;
        if (j === end) {
          if (!best || comparePaths(candidate, best) < 0) best = candidate;
        } else if (rememberPrefix(paths, candidate)) {
          open[estimated].push(candidate);
          priority = Math.min(priority, estimated);
        }
      }
    }
    return best;
  };

  const searchBranchAndBound = (level: number, limit: number) => {
    if (remainingHops[0] > limit) return;
    const paths = new Map([[0, [start]]]);
    const stack = [{ path: start, nextSite: sites.length - 1 }];
    let best: Path | undefined;
    while (stack.length) {
      const branch = stack[stack.length - 1];
      const { path } = branch;
      const j = sites[branch.nextSite--];
      const budget = best?.hops ?? limit;
      if (j <= path.site || path.hops + remainingHops[path.site] > budget) {
        stack.pop();
        continue;
      }
      if (path.hops + 1 + remainingHops[j] > budget
        || samples[j].d - samples[path.site].d > maxHopKm) continue;
      const candidate = extend(path, j, level);
      if (!candidate) continue;
      if (j === end) {
        if (!best || comparePaths(candidate, best) < 0) best = candidate;
      } else if (rememberPrefix(paths, candidate)) {
        stack.push({ path: candidate, nextSite: sites.length - 1 });
      }
    }
    return best;
  };

  const searchHeight = (level: number, limit: number) => {
    if (strategy === 'astar') return searchAStar(level, limit);
    if (strategy === 'branch-bound') return searchBranchAndBound(level, limit);
    if (strategy === 'greedy') {
      let path = start;
      while (path.hops < limit) {
        const candidates = path.hops + 1 === limit ? [end] : farthestFirst;
        let next: Path | undefined;
        for (const j of candidates) {
          next = extend(path, j, level);
          if (next) break;
        }
        if (!next || next.site === end) return next;
        path = next;
      }
      return;
    }

    if (strategy === 'topological') {
      // Earlier sites are final when visited. Fewer hops to the same site
      // also dominates when both prefixes are extended by the same suffix.
      const paths = new Map([[0, start]]);
      for (const i of sites.slice(0, -1)) {
        const path = paths.get(i);
        if (!path || path.hops >= limit) continue;
        const goal = paths.get(end);
        const remaining = Math.min(limit, goal?.hops ?? limit) - path.hops;
        if (remaining < 1) continue;
        for (const j of remaining === 1 ? [end] : sites) keepBest(path, j, level, paths);
      }
      return paths.get(end);
    }

    const informedHops = new Map<number, number>();
    const informedEstimate = (site: number) => {
      if (!informedHops.has(site)) {
        const bound = remainingHops[site];
        informedHops.set(site, bound === 1 && !viableEdge(site, end, level) ? 2 : bound);
      }
      return informedHops.get(site)!;
    };
    let previous = [start];
    for (let hops = 1; hops <= limit && previous.length; hops++) {
      const next = new Map<number, Path>();
      for (const path of previous) {
        for (const j of hops === limit ? [end] : sites) keepBest(path, j, level, next);
      }
      const result = next.get(end);
      if (result) return result;
      previous = Array.from(next.values());
      if ((strategy === 'beam' || strategy === 'beam-informed') && previous.length > beamWidth) {
        previous.sort(strategy === 'beam-informed'
          ? (a, b) => informedEstimate(a.site) - informedEstimate(b.site)
            || samples[b.site].d - samples[a.site].d || comparePaths(a, b)
          : comparePaths);
        previous.length = beamWidth;
      }
    }
  };

  const suggestion = (path: Path, height: number): RepeaterSuggestion => {
    const nodes: Path[] = [];
    for (let prefix: Path | undefined = path; prefix?.incoming; prefix = prefix.previous) nodes.push(prefix);
    nodes.reverse();
    return {
      repeaters: nodes.slice(0, -1).map(node => {
        const { lat, lng, h } = node.incoming!.endpoint;
        return { lat, lng, heightM: height, elevationM: h, atKm: samples[node.site].d };
      }),
      verdict: 'good',
      availabilityPct: path.availability * 100,
      minFadeMarginDb: path.margin,
      hopKm: nodes.map(node => node.incoming!.distanceKm),
    };
  };

  let limit = Math.min(Math.floor(maxRepeaters), sites.length - 2) + 1;
  if (mode !== 'default') {
    const routes: RepeaterSuggestion[] = [];
    let bestMetres = Infinity;
    for (const [level, height] of ladder.entries()) {
      if (height > bestMetres) break;
      let previous = [start];
      for (let hops = 1; hops <= limit && previous.length; hops++) {
        if (mode === 'meters' && (hops - 1) * height > bestMetres) break;
        const finalLayer = hops === limit || (mode === 'meters' && hops * height > bestMetres);
        const next = new Map<number, Path>();
        for (const path of previous) {
          for (const j of finalLayer ? [end] : sites) {
            const candidate = extend(path, j, level);
            const incumbent = next.get(j);
            // Appending the same suffix preserves the ordering by bottleneck
            // margin at a fixed site and hop count.
            if (candidate && (!incumbent || candidate.margin > incumbent.margin)) next.set(j, candidate);
          }
        }
        const goal = next.get(end);
        if (goal) {
          routes.push(suggestion(goal, height));
          if (mode === 'meters') {
            bestMetres = (hops - 1) * height;
            // At fixed positive height, more repeaters increase metres. At zero
            // height they lose the count tiebreaker.
            break;
          }
        }
        next.delete(end);
        previous = [...next.values()];
      }
    }
    if (mode === 'meters') {
      const total = (r: RepeaterSuggestion) => r.repeaters.length * r.repeaters[0].heightM;
      return routes.sort((a, b) => total(a) - total(b) || a.repeaters.length - b.repeaters.length
        || b.minFadeMarginDb - a.minFadeMarginDb);
    }
    return routes.filter(route => !routes.some(other =>
      other !== route && other.repeaters.length <= route.repeaters.length
      && other.repeaters[0].heightM <= route.repeaters[0].heightM
      && other.minFadeMarginDb >= route.minFadeMarginDb));
  }

  let best: Path | undefined;
  let height = 0;
  for (let level = 0; level < ladder.length && limit >= 2; level++) {
    const result = searchHeight(level, limit);
    if (result) {
      best = result;
      height = ladder[level];
      limit = result.hops - 1; // Taller masts must save at least one hop.
    }
  }
  return best ? [suggestion(best, height)] : [];
}

/** Keep diverse short-route suggestions and the existing partial-route fallback. */
export function suggestMultiHop(samples: TerrainSample[], params: LinkParams): RepeaterSuggestion[] {
  const short = suggestRepeaters(samples, params, { pairCandidates: samples.length, screenPairs: true });
  if (short[0]?.verdict === 'good') return short;
  const extended = findRepeaterPath(samples, params);
  return extended ? [extended] : short;
}
