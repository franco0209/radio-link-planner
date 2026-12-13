import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, analyzeLink, analyzeRoute, orderRepeaters, seriesAvailabilityPct, suggestRepeaters, type TerrainSample } from './index';

/** A synthetic path along the equator: flat ground at `base` m with optional narrow ridges. */
function path(km: number, n: number, ridges: { atKm: number; h: number }[] = [], base = 100): TerrainSample[] {
  return Array.from({ length: n }, (_, i) => {
    const d = (km * i) / (n - 1);
    const spike = ridges.some((r) => Math.abs(r.atKm - d) < km / n);
    const h = spike ? Math.max(...ridges.filter((r) => Math.abs(r.atKm - d) < km / n).map((r) => r.h)) : base;
    return { d, h, lat: 0, lng: d / 111.19 };
  });
}

describe('analyzeRoute', () => {
  it('multiplies hop availabilities (series system) and picks the weakest hop', () => {
    const hop1 = path(8, 60);
    const hop2 = path(12, 60);
    const p = { ...DEFAULT_PARAMS };
    const r = analyzeRoute([hop1, hop2], p, [30, 30, 30]);
    const a1 = analyzeLink(hop1, { ...p, heightAM: 30, heightBM: 30 });
    const a2 = analyzeLink(hop2, { ...p, heightAM: 30, heightBM: 30 });
    expect(r.availabilityPct).toBeCloseTo(seriesAvailabilityPct([a1.availabilityPct, a2.availabilityPct]), 9);
    expect(r.availabilityPct).toBeLessThanOrEqual(Math.min(a1.availabilityPct, a2.availabilityPct));
    expect(r.totalKm).toBeCloseTo(20, 6);
    expect(r.weakestHop).toBe(1); // the longer hop has the smaller fade margin
    expect(r.minFadeMarginDb).toBeCloseTo(a2.fadeMarginDb, 9);
  });

  it('reports the worst verdict of any hop', () => {
    const ok = path(5, 40);
    const blocked = path(10, 60, [{ atKm: 5, h: 400 }]);
    const r = analyzeRoute([ok, blocked], DEFAULT_PARAMS, [30, 30, 30]);
    expect(r.verdict).toBe('blocked');
    expect(r.weakestHop).toBe(1);
  });

  it('rejects a heights array of the wrong length', () => {
    expect(() => analyzeRoute([path(5, 40)], DEFAULT_PARAMS, [10])).toThrow();
  });
});

describe('orderRepeaters', () => {
  const A = { lat: 0, lng: 0 };
  const B = { lat: 0, lng: 0.3 };
  const near = { lat: 0, lng: 0.1 };
  const far = { lat: 0, lng: 0.2 };

  it('puts the repeater closer to A first, whatever order they were given in', () => {
    expect(orderRepeaters(A, B, [far, near])).toEqual([near, far]);
    expect(orderRepeaters(A, B, [near, far])).toEqual([near, far]);
  });

  it('keeps the shorter route when a repeater is dragged off the axis', () => {
    // Pulled far north, near the middle, it is still the first stop on the shortest path.
    const dragged = { lat: 0.25, lng: 0.12 };
    expect(orderRepeaters(A, B, [far, dragged])).toEqual([dragged, far]);
    expect(orderRepeaters(A, B, [dragged, far])).toEqual([dragged, far]);
  });

  it('leaves zero or one repeater alone', () => {
    expect(orderRepeaters(A, B, [])).toEqual([]);
    expect(orderRepeaters(A, B, [near])).toEqual([near]);
  });
});

/**
 * Independent reference: try every candidate position (or pair) through the public route API at one
 * mast height and keep the best end-to-end availability among fully viable routes.
 */
function bruteForceBest(direct: TerrainSample[], count: 1 | 2, heightM: number, minHopKm = 0.25): number {
  const n = direct.length;
  const total = direct[n - 1].d;
  const cands = direct.map((_, i) => i).filter((i) => i > 0 && i < n - 1 && direct[i].d >= minHopKm && total - direct[i].d >= minHopKm);
  const rebase = (a: number, b: number) => direct.slice(a, b + 1).map((s) => ({ ...s, d: s.d - direct[a].d }));
  let best = -1;
  const consider = (idx: number[]) => {
    const nodes = [0, ...idx, n - 1];
    const hops = nodes.slice(0, -1).map((from, k) => rebase(from, nodes[k + 1]));
    const r = analyzeRoute(hops, DEFAULT_PARAMS, [DEFAULT_PARAMS.heightAM, ...idx.map(() => heightM), DEFAULT_PARAMS.heightBM], { heightSearch: false });
    if (r.verdict === 'good') best = Math.max(best, r.availabilityPct);
  };
  if (count === 1) cands.forEach((c) => consider([c]));
  else for (const x of cands) for (const y of cands) if (y > x && direct[y].d - direct[x].d >= minHopKm) consider([x, y]);
  return best;
}

describe('optimality against brute force', () => {
  it('1 repeater: the suggestion is the best candidate on the profile', () => {
    const direct = path(20, 167, [{ atKm: 10, h: 300 }]);
    const top = suggestRepeaters(direct, DEFAULT_PARAMS)[0];
    expect(top.repeaters).toHaveLength(1);
    expect(top.availabilityPct).toBeCloseTo(bruteForceBest(direct, 1, top.repeaters[0].heightM), 9);
  });

  it('2 repeaters (no thinning needed): the suggestion is the best pair on the profile', () => {
    const direct = path(21, 75, [
      { atKm: 7, h: 300 },
      { atKm: 14, h: 300 },
    ]);
    const top = suggestRepeaters(direct, DEFAULT_PARAMS)[0];
    expect(top.repeaters).toHaveLength(2);
    expect(top.availabilityPct).toBeCloseTo(bruteForceBest(direct, 2, top.repeaters[0].heightM), 9);
  });

  it('never returns a worse option than a cheaper (fewer repeaters) viable one exists', () => {
    const direct = path(20, 167, [{ atKm: 10, h: 300 }]);
    expect(bruteForceBest(direct, 1, 10)).toBeGreaterThan(0);
    expect(suggestRepeaters(direct, DEFAULT_PARAMS)[0].repeaters).toHaveLength(1);
  });
});

describe('endpoint screening', () => {
  const ridges = path(21, 106, [{ atKm: 7, h: 300 }, { atKm: 14, h: 300 }]);
  const full = { pairCandidates: ridges.length };

  it.each([
    [23, 'good'],
    [10, 'marginal'],
    [-20, undefined],
  ] as const)('preserves the entire exhaustive result at %i dBm', (txPowerDbm, verdict) => {
    const params = { ...DEFAULT_PARAMS, txPowerDbm };
    const ref = suggestRepeaters(ridges, params, full);
    expect(ref[0]?.verdict).toBe(verdict);
    if (verdict) expect(ref[0].repeaters).toHaveLength(2);
    expect(suggestRepeaters(ridges, params, { ...full, screenPairs: true })).toEqual(ref);
  });

  it('keeps an earlier single-site fallback when no pair is viable', () => {
    const samples = path(20, 61, [{ atKm: 10, h: 300 }]);
    const params = { ...DEFAULT_PARAMS, txPowerDbm: 10 };
    const ref = suggestRepeaters(samples, params);
    expect(ref[0].verdict).toBe('marginal');
    expect(ref[0].repeaters).toHaveLength(1);
    expect(suggestRepeaters(samples, params, { screenPairs: true })).toEqual(ref);
  });

  it('preserves ordered alternatives on varied terrain with custom spacing and mast heights', () => {
    for (let k = 1; k <= 12; k++) {
      const samples = path(14, 39).map((s, i) => ({ ...s, h: 100 + 45 * Math.sin(i * k * 0.04) }));
      const opts = { heightLadder: [5, 18, 35], minHopKm: 1.2, maxResults: 5 };
      const params = { ...DEFAULT_PARAMS, heightAM: 7, heightBM: 24, txPowerDbm: 10 + k };
      expect(suggestRepeaters(samples, params, { ...opts, screenPairs: true }))
        .toEqual(suggestRepeaters(samples, params, opts));
    }
  });
});

describe('suggestRepeaters', () => {
  it('puts one repeater on a single ridge and every hop comes out viable', () => {
    const direct = path(20, 167, [{ atKm: 10, h: 300 }]);
    expect(analyzeLink(direct, DEFAULT_PARAMS).verdict).toBe('blocked');

    const out = suggestRepeaters(direct, DEFAULT_PARAMS);
    expect(out.length).toBeGreaterThan(0);
    const best = out[0];
    expect(best.repeaters).toHaveLength(1);
    expect(best.verdict).toBe('good');
    expect(Math.abs(best.repeaters[0].atKm - 10)).toBeLessThan(0.5);
    expect(best.repeaters[0].elevationM).toBe(300);

    // The suggestion must hold up when re-analysed through the public route API.
    const idx = direct.findIndex((s) => s.lat === best.repeaters[0].lat && s.lng === best.repeaters[0].lng);
    const rebase = (a: number, b: number) => direct.slice(a, b + 1).map((s) => ({ ...s, d: s.d - direct[a].d }));
    const route = analyzeRoute([rebase(0, idx), rebase(idx, direct.length - 1)], DEFAULT_PARAMS, [
      DEFAULT_PARAMS.heightAM,
      best.repeaters[0].heightM,
      DEFAULT_PARAMS.heightBM,
    ]);
    expect(route.verdict).toBe('good');
    expect(route.availabilityPct).toBeCloseTo(best.availabilityPct, 6);
  });

  it('uses the lowest mast that works', () => {
    const direct = path(20, 167, [{ atKm: 10, h: 300 }]);
    const best = suggestRepeaters(direct, DEFAULT_PARAMS)[0];
    expect(best.repeaters[0].heightM).toBe(10); // the ridge top already gives clearance
  });

  it('needs two repeaters for two ridges and never offers two when one is enough', () => {
    const two = path(21, 175, [
      { atKm: 7, h: 300 },
      { atKm: 14, h: 300 },
    ]);
    const out = suggestRepeaters(two, DEFAULT_PARAMS);
    expect(out.length).toBeGreaterThan(0);
    expect(out[0].repeaters).toHaveLength(2);
    expect(out[0].verdict).toBe('good');

    const one = path(20, 167, [{ atKm: 10, h: 300 }]);
    expect(suggestRepeaters(one, DEFAULT_PARAMS).every((s) => s.repeaters.length === 1)).toBe(true);
  });

  it('keeps alternative options apart from each other', () => {
    // A broad smooth hill: whatever is returned must be spread out, never a row of neighbours.
    const direct = path(20, 167).map((s) => ({ ...s, h: 100 + Math.max(0, 140 * (1 - Math.abs(s.d - 10) / 5)) }));
    const out = suggestRepeaters(direct, { ...DEFAULT_PARAMS, heightAM: 30, heightBM: 30 }, { maxResults: 3 });
    expect(out.length).toBeGreaterThan(0);
    const spots = out.map((s) => s.repeaters[0].atKm).sort((a, b) => a - b);
    for (let i = 1; i < spots.length; i++) expect(spots[i] - spots[i - 1]).toBeGreaterThanOrEqual(20 * 0.08 - 0.2);
  });

  it('improves a long path that fails on signal alone by splitting it', () => {
    const p = { ...DEFAULT_PARAMS, txPowerDbm: 18, heightAM: 100, heightBM: 100 };
    const direct = path(60, 400);
    const before = analyzeLink(direct, p);
    expect(before.verdict).toBe('blocked');
    expect(before.fadeMarginDb).toBeLessThanOrEqual(0);

    const out = suggestRepeaters(direct, p);
    expect(out.length).toBeGreaterThan(0);
    expect(out[0].verdict).not.toBe('blocked');
    expect(out[0].minFadeMarginDb).toBeGreaterThan(0);
  });

  it('returns nothing when even two repeaters cannot help', () => {
    const p = { ...DEFAULT_PARAMS, txPowerDbm: -20 };
    expect(suggestRepeaters(path(10, 90), p)).toEqual([]);
  });

  it('stays fast in the worst case: a full-size path where nothing works', () => {
    // Every pass runs: 1 and 2 repeaters at all five mast heights, then the fallback.
    const p = { ...DEFAULT_PARAMS, txPowerDbm: -20 };
    const t0 = performance.now();
    const out = suggestRepeaters(path(48, 400), p);
    const ms = performance.now() - t0;
    expect(out).toEqual([]);
    expect(ms).toBeLessThan(1500);
    console.log(`worst-case suggestion search: ${Math.round(ms)} ms`);
  });

  it('handles tiny paths without throwing', () => {
    expect(suggestRepeaters(path(0.3, 8), DEFAULT_PARAMS)).toEqual([]);
  });

  it('is fast enough for the UI thread on a full-size profile', () => {
    const direct = path(48, 400, [
      { atKm: 16, h: 350 },
      { atKm: 33, h: 350 },
    ]);
    const t0 = performance.now();
    const out = suggestRepeaters(direct, DEFAULT_PARAMS);
    const ms = performance.now() - t0;
    expect(out.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(3000);
  });
});
