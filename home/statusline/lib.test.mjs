// Self-check for the quota snapshot: node lib.test.mjs
import assert from 'node:assert/strict';
import { withQuotaStamp } from './lib.mjs';

const now = 1000;
const fresh = { session_id: 'a', rate_limits: { five_hour: { used_percentage: 40, resets_at: 2000 } } };
assert.deepEqual(withQuotaStamp(fresh, null, now), { ...fresh, captured_at: now, rate_limits_captured_at: now });

const prev = { rate_limits: { five_hour: { used_percentage: 40, resets_at: 2000 }, seven_day: { used_percentage: 70, resets_at: 900 } }, rate_limits_captured_at: 800 };
const kept = withQuotaStamp({ session_id: 'b' }, prev, now);
assert.deepEqual(kept.rate_limits, { five_hour: { used_percentage: 40, resets_at: 2000 } }, 'expired windows are dropped');
assert.equal(kept.rate_limits_captured_at, 800, 'carried quotas keep their own age');
assert.equal(kept.captured_at, now);

assert.equal(withQuotaStamp({ session_id: 'c' }, { rate_limits: { five_hour: { resets_at: 10 } } }, now).rate_limits, undefined, 'all windows reset: nothing carried');
assert.equal(withQuotaStamp({ session_id: 'd' }, null, now).rate_limits, undefined);
console.log('ok');
