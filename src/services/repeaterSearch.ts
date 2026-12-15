import { ALGORITHMS, timedSearch, type AlgorithmId, type ComparisonRow, type SearchRequest } from '../core/algorithms';
import { validateRepeaters } from '../core/validateRepeaters';
import type { RepeaterHopExclusion } from '../core/repeaterGraph';
import type { LinkParams, TerrainSample } from '../core/types';
import { fetchTerrainProfile } from './elevation';

function runWorker(worker: Worker, request: SearchRequest, signal: AbortSignal) {
  return new Promise<ReturnType<typeof timedSearch>>((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    const cleanup = () => signal.removeEventListener('abort', cancel);
    worker.onmessage = event => {
      cleanup();
      resolve(event.data);
    };
    worker.onerror = worker.onmessageerror = (event: Event) => {
      cleanup();
      reject(event);
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

/** Each method gets a fresh worker. Validation shares the main thread's DEM cache. */
export async function searchRepeaters(samples: TerrainSample[], params: LinkParams, signal: AbortSignal, id: AlgorithmId = 'auto') {
  signal.throwIfAborted();
  let worker: Worker | undefined;
  let ms = 0;
  try {
    worker = new Worker(new URL('./repeaterSearch.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    // Browsers with workers disabled can still run the same search locally.
  }
  const search = async (excluded: RepeaterHopExclusion[]) => {
    const request = { samples, params, excluded, id };
    if (worker) {
      try {
        const result = await runWorker(worker, request, signal);
        ms += result.ms;
        return result.candidates;
      } catch {
        signal.throwIfAborted();
        worker.terminate();
        worker = undefined;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 30));
    signal.throwIfAborted();
    const result = timedSearch(request);
    ms += result.ms;
    return result.candidates;
  };
  try {
    const result = await validateRepeaters(samples, params, fetchTerrainProfile, search, signal);
    return { ...result, ms };
  } finally {
    worker?.terminate();
  }
}

/** Run sequentially to avoid competing searches and publish each finished row. */
export async function compareAlgorithms(
  samples: TerrainSample[], params: LinkParams, signal: AbortSignal, onRow: (row: ComparisonRow) => void,
) {
  for (const id of ALGORITHMS) {
    if (signal.aborted) return;
    let row: ComparisonRow;
    try {
      const { suggestions, ms, limited, retries } = await searchRepeaters(samples, params, signal, id);
      const best = suggestions[0];
      row = {
        id, ms, retries, limited,
        count: best?.repeaters.length ?? null, heightM: best?.repeaters[0]?.heightM ?? null,
        verdict: best ? (best.verdict === 'good' ? 'good' : 'marginal') : 'none',
      };
    } catch {
      row = { id, ms: 0, retries: 0, limited: false, count: null, heightM: null, verdict: 'error' };
    }
    if (!signal.aborted) onRow(row);
  }
}

/** Return null when the local DEM or workers cannot cover an exact search. */
export async function searchFrontier(samples: TerrainSample[], params: LinkParams, signal: AbortSignal) {
  signal.throwIfAborted();
  let worker: Worker | undefined;
  try {
    const active = new Worker(new URL('./repeaterFrontier.worker.ts', import.meta.url), { type: 'module' });
    worker = active;
    return await new Promise<import('../core/types').RepeaterSuggestion[] | null>((resolve, reject) => {
      const cancel = () => finish(null);
      function finish(result: import('../core/types').RepeaterSuggestion[] | null) {
        signal.removeEventListener('abort', cancel);
        if (signal.aborted) reject(signal.reason);
        else resolve(result);
      }
      signal.addEventListener('abort', cancel, { once: true });
      active.onmessage = event => finish(event.data);
      active.onerror = active.onmessageerror = () => finish(null);
      try {
        active.postMessage({ samples, params });
      } catch {
        finish(null);
      }
    });
  } catch {
    signal.throwIfAborted();
    return null;
  } finally {
    worker?.terminate();
  }
}
