import { timedSearch, type SearchRequest } from '../core/algorithms';

self.onmessage = ({ data }: MessageEvent<SearchRequest>) => {
  self.postMessage(timedSearch(data));
};
