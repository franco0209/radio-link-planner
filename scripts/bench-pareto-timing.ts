import { writeFileSync } from 'node:fs';
import { analyzeRoute } from '../src/core/route';
import { DEFAULT_PARAMS } from '../src/core/analysis';
import { findRepeaterFrontier } from '../src/core/repeaterGraph';
import { compareScores, routeScore } from '../src/core/routeObjectives';
import { clearTerrainTileCache, terrain } from './arequipa-terrain';
import { holdoutBenchmarkCases } from './bench-repeater-cases';

const groups = new Map<string, ReturnType<typeof holdoutBenchmarkCases>>();
// One blocked 8 km link per zone. Keep the candidate count comparable.
for (const item of holdoutBenchmarkCases()) {
  if (item.id.split('_').at(-2) !== '8') continue;
  const group = item.block.split('_').slice(0, 2).join('_');
  const cases = groups.get(group) ?? [];
  cases.push(item);
  groups.set(group, cases);
}
const cases = [...groups.values()].map(group => group[Math.floor(group.length / 2)]);
const round = (p: { lat: number; lng: number }) => ({ lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) });
const rows = [];
let completed = 0;

for (const { id, samples } of cases) {
  const a = samples[0], b = samples.at(-1)!;
  for (let roundId = 0; roundId <= 10; roundId++) {
    const modes = ['cold:post', 'warm:integrated', 'warm:post', 'cold:integrated'];
    for (let index = 0; index < modes.length; index++) {
      const [cache, timing] = modes[(roundId + index) % modes.length].split(':');
      if (cache === 'cold') clearTerrainTileCache();
      else terrain(a, b);
      const start = performance.now();
      const profile = terrain(a, b);
      const loaded = performance.now();
      let profiles = 0;
      const hopProfile = (u: typeof a, v: typeof b) => { profiles++; return terrain(round(u), round(v)); };
      const metrics = { edgesEvaluated: 0, linkAnalyses: 0, transitions: 0 };
      const graph = findRepeaterFrontier(profile, DEFAULT_PARAMS, {
        metrics, hopProfile: timing === 'integrated' ? hopProfile : undefined,
      });
      const searched = performance.now();
      const best = graph.sort((x, y) => compareScores(routeScore(x.repeaters, x.minFadeMarginDb),
        routeScore(y.repeaters, y.minFadeMarginDb), 'meters'))[0];
      if (best) {
        const sites = [a, ...best.repeaters, b];
        analyzeRoute(sites.slice(1).map((v, i) => hopProfile(sites[i], v)), DEFAULT_PARAMS,
          [DEFAULT_PARAMS.heightAM, ...best.repeaters.map(r => r.heightM), DEFAULT_PARAMS.heightBM], { heightSearch: false });
      }
      const validated = performance.now();
      if (roundId) rows.push([id, roundId, cache, timing, loaded - start, searched - loaded,
        validated - searched, validated - start, metrics.edgesEvaluated, metrics.linkAnalyses, profiles]);
    }
  }
  console.log(`${++completed}/${cases.length} timing cases`);
}
writeFileSync(process.argv[2] ?? 'node_modules/.vite/pareto-timing.csv',
  ['case,round,cache,mode,load_ms,search_ms,verify_ms,total_ms,edges,analyses,hop_profiles', ...rows.map(r => r.join(','))].join('\n') + '\n');
