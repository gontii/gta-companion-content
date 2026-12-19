import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSources } from '../scripts/section-retry.mjs';
import { MINUTE } from '../scripts/temporal.mjs';

for (const expectedAt of ['2026-12-17T10:00:00Z','2026-07-02T09:00:00Z']) {
  test('Braki po resecie i wcześniejsze wybudzenie ' + expectedAt, () => {
    const start = Date.parse(expectedAt);
    const state = { expectedAt, pending: true, sectionCoverage: { unresolved: ['bonuses'] } };
    const plan = { at: start + 30 * MINUTE };
    const at = m => start + m * MINUTE;
    const run = m => scheduleSources(at(m), plan, state).at;
    assert.equal(run(0), at(5));
    assert.equal(run(5), at(10));
    assert.equal(run(10), at(25));
    state.nextCheck = { at: at(25) };
    assert.equal(run(12), at(25));
    delete state.nextCheck;
    state.lastError = 'timeout';
    assert.equal(run(0), at(15));
    state.lastError = null;
    state.sectionCoverage.unresolved = [];
    state.pending = false;
    assert.equal(run(0), plan.at);
  });
}
