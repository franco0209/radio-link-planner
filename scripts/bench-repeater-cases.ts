import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { analyzeLink, DEFAULT_PARAMS } from '../src/core/analysis';
import { terrain } from './arequipa-terrain';

export function repeaterBenchmarkCases(extended: boolean) {
  const rows = readFileSync('docs/pilot-arequipa.csv', 'utf8').trim().split(/\r?\n/).slice(1);
  const cases = rows.map(row => row.split(',')).filter(row => row[7] === 'blocked')
    .map(([id, latA, lngA, latB, lngB]) => ({
      id, samples: terrain({ lat: +latA, lng: +lngA }, { lat: +latB, lng: +lngB }),
    }));
  assert.equal(cases.length, 58);

  if (extended) {
    // Fixed grid independent of the Arequipa pilot. Keep every blocked direct link.
    for (const [zone, lat, lng] of [['Cusco', -13.52, -71.75], ['Lima', -12.16, -76.72], ['Loreto', -3.72, -73.32]] as const) {
      const before = cases.length;
      for (const dy of [-0.05, 0.05]) for (const dx of [-0.05, 0.05]) {
        for (const km of [12, 24]) for (const bearing of [0, 90]) {
          const endpoint = (sign: number) => ({
            lat: lat + dy + (bearing === 0 ? sign * km / (2 * 111.195) : 0),
            lng: lng + dx + (bearing === 90 ? sign * km / (2 * 111.195 * Math.cos((lat + dy) * Math.PI / 180)) : 0),
          });
          const samples = terrain(endpoint(-1), endpoint(1));
          if (analyzeLink(samples, DEFAULT_PARAMS, { heightSearch: false }).verdict === 'blocked') {
            cases.push({ id: [zone, dy, dx, km, bearing].join('_'), samples });
          }
        }
      }
      console.log(zone, cases.length - before, '/ 16');
    }
  }
  return cases;
}
