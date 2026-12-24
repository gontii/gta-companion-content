import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSources } from '../scripts/section-retry.mjs';
import { MINUTE } from '../scripts/temporal.mjs';

for (const expectedAt of ['2026-12-17T10:00:00Z','2026-12-31T10:00:00Z','2026-07-02T09:00:00Z']) {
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

test('środowe pobranie przy starcie rotacji i ponowienia nie czekają na czwartkowe wydanie', () => {
  const start = Date.parse('2026-12-30T10:00:00Z');
  const state = { expectedAt:'2026-12-24T10:00:00Z', pending:true, sectionCoverage:{ unresolved:['bonuses'] } };
  const at = m => start + m * MINUTE;
  const run = m => scheduleSources(at(m), { at:at(30) }, state).at;
  assert.equal(run(-10), at(0));
  assert.equal(run(0), at(5));
  assert.equal(run(5), at(10));
  assert.equal(run(10), at(25));
});
