import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { distanceKm, samplePath } from '../src/core/geo';
import type { LatLng, TerrainSample } from '../src/core/types';
import { sampleTile, tileOf, TILE_SIZE } from '../src/services/dem';
import { sampleCountFor } from '../src/services/elevation';

const tiles = new Map<string, Int16Array>();

export function clearTerrainTileCache() {
  tiles.clear();
}

function elevation(point: LatLng) {
  const { id, lat0, lng0 } = tileOf(point);
  let tile = tiles.get(id);
  if (!tile) {
    const bytes = gunzipSync(readFileSync(`public/dem/${id}.bin.gz`));
    assert.equal(bytes.length, 2 * TILE_SIZE ** 2);
    tile = new Int16Array(bytes.buffer, bytes.byteOffset, TILE_SIZE ** 2);
    tiles.set(id, tile);
  }
  return sampleTile(tile, lat0, lng0, point);
}

export function terrain(a: LatLng, b: LatLng): TerrainSample[] {
  const km = distanceKm(a, b);
  const n = sampleCountFor(km);
  return samplePath(a, b, n).map((point, i) => ({ ...point, h: elevation(point), d: km * i / (n - 1) }));
}
