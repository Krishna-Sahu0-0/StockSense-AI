import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readCalendar } from '../lib/alert-polling.ts';

const epoch = iso => Date.parse(iso + 'Z') / 1000;
const windowFor = (open, close) => ({ symbols: ['FIX'], opensAt: epoch(open), closesAt: epoch(close) });
const before = windowFor('2026-03-06T14:30', '2026-03-06T21:00');
const after = windowFor('2026-03-09T13:30', '2026-03-09T20:00');
const short = windowFor('2026-11-27T14:30', '2026-11-27T18:00');
const rows = [short, before, after];
const status = (time, data = rows) => readCalendar(JSON.stringify(data), time).status;
for (const row of rows) {
    assert.equal(status(row.opensAt - 1), 'no-active-session');
    assert.equal(status(row.opensAt), 'active');
    assert.equal(status(row.closesAt - 1), 'active');
}
assert.equal(status(epoch('2026-11-26T16:00')), 'no-active-session');
assert.equal(status(short.closesAt), 'expired-calendar');
assert.equal(status(before.opensAt, [...rows, { ...short, opensAt: short.opensAt + 1 }]), 'invalid-calendar');
assert.equal(status(before.opensAt, [...rows, { ...short, symbols: ['OTHER'] }]), 'active');
for (const bad of [{ symbols: [] }, { symbols: ['fix'] }, { symbols: ['FIX', 'FIX'] },
    { opensAt: before.closesAt }, { opensAt: before.opensAt * 1000, closesAt: before.opensAt * 1000 + 60 }]) {
    assert.equal(status(before.opensAt, [{ ...before, ...bad }]), 'invalid-calendar');
}

const now = Math.floor(Date.now() / 1000);
const env = { ALERT_SCHEDULE_ENABLED: 'true', ALERT_POLL_MINUTES: '10',
    ALERT_SESSION_WINDOWS: JSON.stringify([{ opensAt: now - 60, closesAt: now + 600, symbols: ['FIX'] }]) };
function check(overrides, code, ...symbols) {
    const result = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
        '--import=./scripts/loopback-only.mjs', 'scripts/check-alert-schedule.mjs', ...symbols],
    { env: { ...env, ...overrides }, encoding: 'utf8' });
    assert.equal(result.status, code);
    assert.equal(result.stderr, '');
    assert.ok(!result.stdout.includes('SENTINEL'));
    return JSON.parse(result.stdout);
}
assert.equal(check({}, 0).coverage[0].expiresWithin7Days, true);
assert.equal(check({}, 0).coverage[0].renewBeforeNextSession, true);
const expired = { opensAt: now - 120, closesAt: now - 60, symbols: ['OLD'] };
const future = { opensAt: now + 3600, closesAt: now + 7200, symbols: ['FIX'] };
const mixed = check({ ALERT_SESSION_WINDOWS: JSON.stringify([expired, future]) }, 1, 'FIX', 'OLD');
assert.deepEqual(mixed.coverage.map(row => row.state), ['closed', 'expired']);
assert.equal(mixed.coverage[0].renewBeforeNextSession, false);
assert.equal(check({ ALERT_SCHEDULE_ENABLED: 'yes' }, 1).registration, 'invalid-flag');
assert.equal(check({}, 1, 'OTHER').coverage[1].state, 'missing');
assert.equal(check({ ALERT_SCHEDULE_ENABLED: 'false' }, 1).registration, 'disabled');
assert.equal(check({ ALERT_POLL_MINUTES: '12' }, 1).registration, 'invalid-interval');
assert.equal(check({ ALERT_SESSION_WINDOWS: 'SENTINEL{' }, 1).calendar, 'invalid-calendar');
assert.equal(check({ ALERT_SESSION_WINDOWS: '[]' }, 1).calendar, 'missing-calendar');
console.log('Alert calendar boundaries, DST, holiday, early close, overlap and offline coverage checks passed');
