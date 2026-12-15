import { expect, it } from 'vitest';
import { DEFAULT_PARAMS, analyzeLink } from './analysis';
import { optimizeFixedSites } from './routeObjectives';
import { REPEATER_HEIGHT_LADDER } from './repeaters';
import { hopParams } from './route';

it('finds the lowest total mast height on fixed sites and honors a locked site', () => {
  const repeaters = [{ lat: 0, lng: .03, heightM: 45 }, { lat: 0, lng: .06, heightM: 45 }];
  const hops = [104, 116, 112].map(h => [
    { lat: 0, lng: 0, d: 0, h: 100 }, { lat: 0, lng: .015, d: 1.5, h }, { lat: 0, lng: .03, d: 3, h: 100 },
  ]);
  for (const lock of [true, false]) {
    const levels = [lock ? [45] : REPEATER_HEIGHT_LADDER, REPEATER_HEIGHT_LADDER];
    const exhaust = levels[0].flatMap(a => levels[1].map(b => [10, a, b, 10])).filter(h =>
      hops.every((profile, k) => analyzeLink(profile, hopParams(DEFAULT_PARAMS, h[k], h[k+1]), { heightSearch: false }).verdict === 'good'));
    expect(exhaust.length).toBeGreaterThan(0);
    const suggestions = optimizeFixedSites(repeaters, hops, DEFAULT_PARAMS, [lock]);
    expect(Math.min(...suggestions.map(s => s.repeaters[0].heightM + s.repeaters[1].heightM)))
      .toBe(Math.min(...exhaust.map(h => h[1] + h[2])));
    if (lock) expect(suggestions.every(s => s.repeaters[0].heightM === 45)).toBe(true);
    expect(suggestions.every(s => s.verdict === 'good')).toBe(true);
  }
});
