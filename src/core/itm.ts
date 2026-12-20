import binary from './itmBinary';
import type { TerrainSample } from './types';

interface Itm {
  memory: WebAssembly.Memory;
  buffer(): number;
  loss(a: number, b: number, f: number, location: number, situation: number): number;
}
let engine: Itm | undefined;

// NTIA ITM requires an evenly spaced profile in metres.
export function itmLoss(path: TerrainSample[], a: number, b: number, f: number, location = 50, situation = 50) {
  const n = path.length - 1,
    d = path[n].d;
  if (
    n < 1 ||
    n > 65536 ||
    d < 1 ||
    d > 2000 ||
    f < 20 ||
    f > 20000 ||
    Math.min(a, b) < 0.5 ||
    Math.max(a, b) > 3000
  )
    return null;
  try {
    if (!engine) {
      const bytes = Uint8Array.from(atob(binary), (c) => c.charCodeAt(0));
      engine = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as unknown as Itm;
    }
    const pfl = new Float64Array(engine.memory.buffer, engine.buffer(), n + 3);
    pfl[0] = n;
    pfl[1] = (1000 * d) / n;
    for (let i = 0, j = 1; i <= n; i++) {
      const x = (d * i) / n;
      while (j < n && path[j].d < x) j++;
      const left = path[j - 1],
        right = path[j];
      pfl[i + 2] = left.h + ((right.h - left.h) * (x - left.d)) / (right.d - left.d);
    }
    const db = engine.loss(a, b, f, location, situation);
    return db > 0 && Number.isFinite(db) ? db : null;
  } catch {
    engine = undefined;
    return null;
  }
}
