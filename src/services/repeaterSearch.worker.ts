import { suggestMultiHop } from '../core/repeaterGraph';
import type { LinkParams, TerrainSample } from '../core/types';

self.onmessage = ({ data }: MessageEvent<{ samples: TerrainSample[]; params: LinkParams }>) => {
  self.postMessage(suggestMultiHop(data.samples, data.params));
};
