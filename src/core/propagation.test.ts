import { expect, it } from 'vitest';
import data from './itm-profile.csv?raw';
import { itmLoss } from './itm';
import { analyzeLink, DEFAULT_PARAMS } from './analysis';
import { worstMonth } from './propagation';
import { decodeState, encodeState } from '../state/urlState';

const path = [0, 60, 0, 60, 0].map((h, i) => ({ h, d: i * 2, lat: 0, lng: 0 }));
it('matches NTIA p2p.csv case 1', () => {
  const [, step, ...h] = data.trim().split(',').map(Number);
  expect(
    itmLoss(
      h.map((h, i) => ({ h, d: (i * step) / 1000, lat: 0, lng: 0 })),
      10,
      1,
      230,
      17,
      23,
    ),
  ).toBeCloseTo(207.65, 1);
});
it('accounts for both peaks and preserves reciprocity', () => {
  const loss = (model: number) => analyzeLink(path, { ...DEFAULT_PARAMS, model }).diffractionDb;
  expect(loss(1)).toBeGreaterThan(loss(0));
  expect(loss(2)).toBeGreaterThan(loss(0));
  const reverse = path.map((s, i) => ({ ...s, h: path[4 - i].h }));
  expect(analyzeLink(reverse, { ...DEFAULT_PARAMS, model: 2 }).diffractionDb).toBeCloseTo(loss(2));
});
it('uses ITM only within its supported domain', () => {
  const params = { ...DEFAULT_PARAMS, model: 3 };
  const result = analyzeLink(path, params);
  expect(result.modelUsed).toBe(3);
  expect(result.rxLevelDbm).toBeCloseTo(68 - result.pathLossDb!);
  expect(analyzeLink(path, { ...params, freqMHz: 24000 }).modelUsed).toBe(0);
  expect(decodeState(encodeState({ a: null, b: null, repeaters: [], params })).params).toEqual(params);
});
it('reduces worst month exceedance by ten per 10 dB', () => {
  const pw = (a: number) => worstMonth(20, 6, 100, 120, a, 0.0001);
  expect(pw(30) * 10).toBeCloseTo(pw(20), 9);
});
it('matches Py1812 vertical land spherical correction at 40 km', () => {
  const flat = path.map((s, i) => ({ ...s, h: 0, d: i * 10 }));
  expect(analyzeLink(flat, { ...DEFAULT_PARAMS, model: 2 }).diffractionDb).toBeCloseTo(38.89966, 3);
});
it('reports the diffraction terms used in the displayed budget', () => {
  const edges = analyzeLink(path, { ...DEFAULT_PARAMS, model: 1 });
  expect(edges.diffractionTerms!.reduce((a, b) => a + b, 0)).toBeCloseTo(edges.diffractionDb);
  const delta = analyzeLink(path, { ...DEFAULT_PARAMS, model: 2 });
  const [actual, sphere, smooth] = delta.diffractionTerms!;
  expect(actual + Math.max(0, sphere - smooth)).toBeCloseTo(delta.diffractionDb);
});
it('uses Friis alone for loss while retaining the LOS obstruction check', () => {
  const params = { ...DEFAULT_PARAMS, model: 4 };
  const h = analyzeLink(path, params);
  expect(h.pathLossDb).toBe(h.fsplDb);
  expect(h.reason.kind).toBe('blocked');
  expect(decodeState(encodeState({ a: null, b: null, repeaters: [], params })).params.model).toBe(4);
});
