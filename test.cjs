const assert = require('node:assert/strict');
const { scenarios, variants, run, summarize } = require('./simulator.js');
const replay = (id, policy, trial) => run(scenarios.find(s => s.id === id), policy, trial);

assert.equal(replay('pause', 'baseline').interrupted, true);
assert.equal(replay('pause', 'checked').interrupted, false);
assert.equal(replay('before', 'baseline').falseConfirmation, true);
assert.equal(replay('before', 'checked').attempts, 2);
assert.equal(replay('after', 'checked').attempts, 1);
assert.equal(replay('duplicate', 'baseline').calendar.length, 2);
assert.equal(replay('late', 'baseline').calendar.length, 2);
assert.equal(replay('late', 'checked').attempts, 2);
assert.equal(replay('late', 'checked').writes, 1);
assert.equal(replay('limited', 'checked').attempts, 2);
assert.equal(replay('invalid', 'checked').outcome, 'handoff');
assert.equal(replay('invalid', 'checked').writes, 1);
assert.equal(replay('occupied', 'checked').outcome, 'unavailable');
assert.equal(replay('unverified', 'checked').attempts, 0);
assert.equal(replay('cancelled', 'checked').attempts, 0);
assert.equal(replay('ambiguous', 'checked').outcome, 'clarify');
assert.equal(replay('correction', 'checked').calendar[0], 'Mon 11:00 IST');
assert.deepEqual(replay('late', 'checked', 4), replay('late', 'checked', 4));

for (const scenario of scenarios) {
  for (let trial = 0; trial < variants; trial++) {
    const result = run(scenario, 'checked', trial);
    assert.equal(result.workflowPass, true, scenario.id + ' trial ' + trial);
    for (const trace of [result, run(scenario, 'baseline', trial)]) {
      assert.ok(trace.events.every((event, i) => i === 0 || event.at >= trace.events[i - 1].at));
    }
  }
}
assert.deepEqual(summarize('checked'), {
  total: 120, bookingRuns: 72, verified: 72, falseConfirmations: 0,
  interrupted: 0, duplicateBookings: 0, p90: 812, stable: 15
});
console.log(JSON.stringify({ baseline: summarize('baseline'), checked: summarize('checked') }, null, 2));
