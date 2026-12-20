// Self-check for the quota snapshot: node lib.test.mjs
import assert from 'node:assert/strict';
import { withQuotaStamp, quotasFromEvent, sessionFile, contextLimit } from './lib.mjs';

assert.equal(contextLimit(355000, 87, null), 400000, 'derived from tokens and percentage, to 50k');
assert.equal(contextLimit(335100, 84, null), 400000);
assert.equal(contextLimit(45000, 11, null), null, 'too imprecise under 20%');
assert.equal(contextLimit(45000, 11, 400000), 400000, 'configured window wins');

assert.equal(sessionFile('../../etc/passwd'), null, 'session ids cannot escape the sessions dir');
assert.equal(sessionFile(undefined), null);
assert.match(sessionFile('80283396-bb60-400f'), /statusline-sessions[\\/]80283396-bb60-400f\.json$/);

const event = { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: {
  five_hour: { utilization: 0.654, resetsAt: 1500 }, seven_day: { utilization: 0.85, resetsAt: 9000 } } } };
assert.deepEqual(quotasFromEvent(event), { five_hour: { used_percentage: 65, resets_at: 1500 }, seven_day: { used_percentage: 85, resets_at: 9000 } });
assert.equal(quotasFromEvent({ type: 'rate_limit_event', rate_limit_info: {} }), null);
assert.equal(quotasFromEvent(undefined), null);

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
