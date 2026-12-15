import { distanceKm, samplePath } from '../core/geo';
import { findRepeaterFrontier } from '../core/repeaterGraph';
import type { LatLng, LinkParams, TerrainSample } from '../core/types';
import { loadLocalTiles, sampleTile, tileOf } from './dem';
import { sampleCountFor } from './elevation';

onmessage = async ({ data }: MessageEvent<{ samples: TerrainSample[]; params: LinkParams }>) => {
  try {
    const { samples, params } = data;
    const tiles = await loadLocalTiles(samplePath(samples[0], samples.at(-1)!, samples.length * 4));
    if (!tiles) { postMessage(null); return; }
    const round = (p: LatLng) => ({ lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)) });
    const hopProfile = (u: LatLng, v: LatLng) => {
      const a = round(u), b = round(v);
      const km = distanceKm(a, b);
      const n = sampleCountFor(km);
      return samplePath(a, b, n).map((point, i) => {
        const { id, lat0, lng0 } = tileOf(point);
        const tile = tiles.get(id);
        if (!tile) throw new Error('DEM coverage');
        return { ...point, d: km * i / (n - 1), h: sampleTile(tile, lat0, lng0, point) };
      });
    };
    const frontier = findRepeaterFrontier(samples, params, { hopProfile });
    postMessage(frontier.map(route => {
      const nodes = [samples[0], ...route.repeaters, samples.at(-1)!];
      return { ...route, hopTerrain: nodes.slice(1).map((v, i) => hopProfile(nodes[i], v)) };
    }));
  } catch {
    postMessage(null);
  }
};
