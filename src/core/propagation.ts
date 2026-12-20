import type { ProfilePoint, TerrainSample, LinkParams } from './types';
import { knifeEdgeLossDb } from './rf';

export const models = ['Knife Edge', 'Deygout', 'Delta-Bullington', 'Longley-Rice (ITM)', 'Friis (FSPL)'];

// Classic recursive Deygout, using an explicit stack for long paths.
export function deygout(path: ProfilePoint[], f: number, terms?: number[]) {
  const last = path.length - 1;
  const height = (i: number) => (i === 0 || i === last ? path[i].los : path[i].ground);
  const stack = [[0, last]];
  let sum = 0;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const d = path[b].d - path[a].d;
    let peak = -1,
      loss = 0;
    for (let i = a + 1; i < b; i++) {
      const x = path[i].d - path[a].d;
      const h = height(i) - height(a) - ((height(b) - height(a)) * x) / d;
      const j = knifeEdgeLossDb(h, x, d - x, f);
      if (j > loss) {
        peak = i;
        loss = j;
      }
    }
    if (peak >= 0) {
      terms?.push(loss);
      sum += loss;
      stack.push([a, peak], [peak, b]);
    }
  }
  return sum;
}

// ITU-R P.1812 spherical-earth term, vertical polarization over land.
function spherical(d: number, a: number, b: number, radius: number, f: number) {
  const tangent = 500 * (d / (Math.sqrt(a) + Math.sqrt(b))) ** 2;
  let scale = 1;
  if (radius > tangent) {
    const m = (250 * d * d) / (radius * (a + b));
    const c = (a - b) / (a + b);
    const x =
      (d / 2) *
      (1 +
        2 *
          Math.sqrt((m + 1) / (3 * m)) *
          Math.cos(Math.PI / 3 + Math.acos(1.5 * c * Math.sqrt((3 * m) / (m + 1) ** 3)) / 3));
    const y = d - x;
    const clearance = (a * y + b * x) / d - (500 * x * y) / radius;
    const required = 17.456 * Math.sqrt((x * y * 0.2998) / f / d);
    if (clearance >= required) return 0;
    scale -= clearance / required;
    radius = tangent;
  }
  const s = ((18 * 0.003) / f) ** 2;
  const k = 0.036 * (radius * f) ** (-1 / 3) * (21 ** 2 + s) ** -0.25 * Math.sqrt(22 ** 2 + s);
  const beta = (1 + 1.6 * k * k + 0.67 * k ** 4) / (1 + 4.5 * k * k + 1.53 * k ** 4);
  const X = 21.88 * beta * Math.cbrt(f / radius ** 2) * d;
  const F = X >= 1.6 ? 11 + 10 * Math.log10(X) - 17.6 * X : -20 * Math.log10(X) - 5.6488 * X ** 1.425;
  function gain(h: number) {
    const B = 0.9575 * beta ** 2 * Math.cbrt((f * f) / radius) * h;
    return Math.max(
      2 + 20 * Math.log10(k),
      B > 2 ? 17.6 * Math.sqrt(B - 1.1) - 5 * Math.log10(B - 1.1) - 8 : 20 * Math.log10(B + 0.1 * B ** 3),
    );
  }
  return scale * Math.max(0, -F - gain(a) - gain(b));
}

export function deltaBullington(path: TerrainSample[], p: LinkParams, terms?: number[]) {
  const n = path.length - 1,
    d = path[n].d,
    radius = 6371 * p.kFactor;
  const tx = path[0].h + p.heightAM,
    rx = path[n].h + p.heightBM;
  if (n < 2 || d <= 0) return 0;
  function bull(a: number, b: number, smooth: boolean) {
    let left = -Infinity,
      right = -Infinity,
      j = 0;
    for (let i = 1; i < n; i++) {
      const x = path[i].d,
        y = d - x;
      const h = (smooth ? 0 : path[i].h) + (500 * x * y) / radius - (a * y + b * x) / d;
      left = Math.max(left, h / x);
      right = Math.max(right, h / y);
      j = Math.max(j, knifeEdgeLossDb(h, x, y, p.freqMHz));
    }
    if (left > 0) {
      const x = (d * right) / (left + right);
      j = knifeEdgeLossDb(left * x, x, d - x, p.freqMHz);
    }
    return j + (1 - Math.exp(-j / 6)) * (10 + 0.02 * d);
  }
  // Least-squares smooth surface with obstacle correction.
  let v1 = 0,
    v2 = 0,
    obs = 0,
    l = 0,
    r = 0;
  for (let i = 1; i <= n; i++) {
    const { d: x, h } = path[i],
      prev = path[i - 1];
    v1 += (x - prev.d) * (h + prev.h);
    v2 += (x - prev.d) * (h * (2 * x + prev.d) + prev.h * (x + 2 * prev.d));
    if (i === n) break;
    const u = h - tx - ((rx - tx) * x) / d;
    obs = Math.max(obs, u);
    l = Math.max(l, u / x);
    r = Math.max(r, u / (d - x));
  }
  const correction = obs > 0 ? obs / (l + r) : 0;
  const a = Math.max(p.heightAM, tx - (2 * v1 * d - v2) / d ** 2 + l * correction);
  const b = Math.max(p.heightBM, rx - (v2 - v1 * d) / d ** 2 + r * correction);
  const actual = bull(tx, rx, false);
  const sphere = spherical(d, a, b, radius, p.freqMHz / 1000);
  const smooth = bull(a, b, true);
  terms?.push(actual, sphere, smooth);
  return actual + Math.max(0, sphere - smooth);
}

// P.530-17 eq. 7. Deep-fade exceedance in percent, average worst month.
export function worstMonth(d: number, ghz: number, a: number, b: number, fade: number, k: number) {
  return Math.min(
    100,
    k * d ** 3.4 * (1 + Math.abs(a - b) / d) ** -1.03 * ghz ** 0.8 * 10 ** (-0.00076 * Math.min(a, b) - fade / 10),
  );
}
