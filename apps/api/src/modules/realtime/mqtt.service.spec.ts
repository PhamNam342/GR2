import { matches } from './mqtt.service.js';

describe('matches (topic filter MQTT)', () => {
  it('khớp +, # và bỏ tiền tố $share/<group>/', () => {
    const shared = '$share/api/tour/+/round/+/commands';
    expect(matches(shared, 'tour/t1/round/r1/commands')).toBe(true);
    expect(matches(shared, 'tour/t1/round/r1/events')).toBe(false);
    expect(matches(shared, 'tour/t1/round/r1/commands/x')).toBe(false);
    expect(matches('tour/t1/#', 'tour/t1/round/r1/status')).toBe(true);
    expect(matches('tour/t1/#', 'tour/t2/round/r1/status')).toBe(false);
    expect(matches('tour/+/notify/u1', 'tour/t1/notify/u1')).toBe(true);
  });
});
