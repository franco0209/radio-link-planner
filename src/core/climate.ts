import grids from './peruClimate.json';
import type { LatLng } from './types';

function sample(grid: number[][], x: number, y: number) {
  const i = Math.min(grid.length - 2, Math.floor(y)),
    j = Math.min(grid[0].length - 2, Math.floor(x));
  const row = (r: number) => grid[r][j] + (grid[r][j + 1] - grid[r][j]) * (x - j);
  return row(i) + (row(i + 1) - row(i)) * (y - i);
}

/** Bilinear interpolation at hop midpoint. No extrapolation beyond regional maps. */
export function climateAt({ lat, lng }: LatLng) {
  const x = lng + 84,
    y = lat + 21;
  if (!(x >= 0 && x <= 18 && y >= 0 && y <= 24)) return null;
  const rate = sample(grids.rain, x * 8, y * 8);
  const dn = sample(grids.gradient, x / 0.75, y / 0.75);
  const sa = sample(grids.roughness, x * 2, y * 2);
  return { rate, k: 10 ** (-4.4 - 0.0027 * dn) * (10 + sa) ** -0.46, dn, sa };
}
