import { it, expect } from 'vitest';
import { DEFAULT_PARAMS } from './analysis';
import { receiverProposal, equipmentTrial } from './equipment';

const flat = [0, 5, 10].map((d) => ({ d, h: 0, lat: 0, lng: 0 }));
const params = { ...DEFAULT_PARAMS, rxSensitivityDbm: -60, heightAM: 20, heightBM: 20 };
it('targets 15 dB on the weakest hop without changing the original receiver', () => {
  const result = receiverProposal([flat], params, [], [])!;
  expect(params.rxSensitivityDbm).toBe(-60);
  expect(result.params.rxSensitivityDbm).toBeLessThan(-60);
  expect(equipmentTrial([flat], result.params, []).verdict).toBe('good');
  expect(
    equipmentTrial([flat], { ...params, rxSensitivityDbm: result.params.rxSensitivityDbm + 1 }, []).verdict,
  ).toBe('marginal');
});
it('keeps locked masts and rejects a blocked path', () => {
  const ridge = flat.map((s, i) => ({ ...s, h: i === 1 ? 10 : 0 }));
  expect(receiverProposal([ridge, flat], params, [10], [true])).toBeNull();
  const trial = receiverProposal([ridge, flat], params, [10], [false]);
  expect(trial?.heights[0]).toBeGreaterThan(10);
  expect(receiverProposal([ridge.map((s) => ({ ...s, h: s.h * 20 })), flat], params, [10], [])).toBeNull();
});
