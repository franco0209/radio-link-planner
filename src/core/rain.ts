/** P.838-3 tables 1–4. GHz, elevation in radians, vertical polarization. */
export function rainCoefficients(f: number, elevation: number) {
  const x = Math.log10(f);
  const fit = (m: number, c: number, terms: number[][]) =>
    terms.reduce((v, [a, b, w]) => v + a * Math.exp(-(((x - b) / w) ** 2)), m * x + c);
  const kh =
    10 **
    fit(-0.18961, 0.71147, [
      [-5.3398, -0.10008, 1.13098],
      [-0.35351, 1.2697, 0.454],
      [-0.23789, 0.86036, 0.15354],
      [-0.94158, 0.64552, 0.16817],
    ]);
  const kv =
    10 **
    fit(-0.16398, 0.63297, [
      [-3.80595, 0.56934, 0.81061],
      [-3.44965, -0.22911, 0.51059],
      [-0.39902, 0.73042, 0.11899],
      [0.50167, 1.07319, 0.27195],
    ]);
  const ah = fit(0.67849, -1.95537, [
    [-0.14318, 1.82442, -0.55187],
    [0.29591, 0.77564, 0.19822],
    [0.32177, 0.63773, 0.13164],
    [-5.3761, -0.9623, 1.47828],
    [16.1721, -3.2998, 3.4399],
  ]);
  const av = fit(-0.053739, 0.83433, [
    [-0.07771, 2.3384, -0.76284],
    [0.56727, 0.95545, 0.54039],
    [-0.20238, 1.1452, 0.26809],
    [-48.2991, 0.791669, 0.116226],
    [48.5833, 0.791459, 0.116479],
  ]);
  const vertical = Math.cos(elevation) ** 2;
  const k = (kh + kv - (kh - kv) * vertical) / 2;
  return { k, alpha: (kh * ah + kv * av - (kh * ah - kv * av) * vertical) / (2 * k) };
}

/** P.530-17 terrestrial rain, annual exceedance in percent. */
export function rainLoss(d: number, f: number, deltaM: number, rate: number, p = 0.01) {
  if (!(d > 0 && d <= 60 && f >= 1 && f <= 100 && rate > 0 && p >= 0.001 && p <= 1)) return null;
  const { k, alpha } = rainCoefficients(f, Math.atan2(deltaM, 1000 * d));
  const gamma = k * rate ** alpha;
  const divisor = 0.477 * d ** 0.633 * rate ** (0.073 * alpha) * f ** 0.123 - 10.579 * (1 - Math.exp(-0.024 * d));
  if (divisor <= 0) return null;
  const a001 = gamma * d * Math.min(2.5, 1 / divisor);
  // Apply the same p-curve across the full interval as ITU-Rpy 0.4.0.
  const c0 = 0.12 + 0.4 * Math.max(0, Math.log10(f / 10)) ** 0.8;
  const c1 = 0.07 ** c0 * 0.12 ** (1 - c0);
  const c2 = 0.855 * c0 + 0.546 * (1 - c0);
  const c3 = 0.139 * c0 + 0.043 * (1 - c0);
  return a001 * c1 * p ** (-c2 - c3 * Math.log10(p));
}
