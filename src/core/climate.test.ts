import { it, expect } from 'vitest';
import { climateAt } from './climate';
import { rainLoss } from './rain';
import { worstMonth } from './propagation';

// ITU-Rpy 0.4.0 P.837-7 / P.530-17 / P.838-3, vertical, flat 10 km hop at 18 GHz.
it.each([
  [-16.55, -71.7, 9.7964, 6.32810442, 0.0014485127],
  [-3.75, -73.25, 99.156, 42.03901021, 0.0288785123],
  [-12, -77, 8.992, 5.9138785, 0.0006893829],
])('checks regional maps and losses at %s, %s', (lat, lng, rate, db, pw) => {
  const c = climateAt({ lat, lng })!;
  expect(c.rate).toBeCloseTo(rate, 5);
  expect(rainLoss(10, 18, 0, c.rate)).toBeCloseTo(db, 5);
  expect(worstMonth(10, 18, 100, 100, 20, c.k)).toBeCloseTo(pw, 8);
});
it('does not extrapolate climate or rain statistics', () => {
  expect(climateAt({ lat: 5, lng: 0 })).toBeNull();
  expect(rainLoss(61, 18, 0, 50)).toBeNull();
  expect(rainLoss(10, 0.915, 0, 50)).toBeNull();
  expect(rainLoss(10, 18, 0, 50, 0.001)!).toBeGreaterThan(rainLoss(10, 18, 0, 50, 0.1)!);
});
