'use strict';

const { scenarios, variants, run, summarize } = window.simulator;
const get = id => document.getElementById(id);
const select = get('case');
const trial = get('trial');
const slider = get('time');
const play = get('play');
const compare = get('compare');
const policies = [['baseline', 'Baseline'], ['checked', 'Verify before confirming']];
let traces = [];
let frame;
const seconds = ms => (ms / 1000).toFixed(2) + ' s';
const percent = (n, d) => Math.round(100 * n / d) + '%';

function node(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

for (const scenario of scenarios) select.add(new Option(scenario.name, scenario.id));
for (let i = 0; i < variants; i++) trial.add(new Option(String(i + 1), String(i)));
select.value = 'before';

get('suite-size').textContent = `Synthetic suite · ${scenarios.length} scenarios × ${variants} timing variants per policy`;
const outcomeLabels = {
  confirmed: 'Booking confirmed', handoff: 'Handed off to front desk',
  clarify: 'Asked for time zone', cancelled: 'Left booking unchanged', unavailable: 'Reported slot unavailable'
};

const metrics = [
  ['Verified reschedules', s => `${s.verified}/${s.bookingRuns} (${percent(s.verified, s.bookingRuns)})`],
  ['False confirmations', s => `${s.falseConfirmations}/${s.total}`],
  ['Duplicate bookings', s => `${s.duplicateBookings}/${s.total}`],
  ['Premature interruptions', s => `${s.interrupted}/${s.total} (${percent(s.interrupted, s.total)})`],
  ['P90 first response · simulated', s => s.p90 + ' ms'],
  ['Scenarios passing all 8 variants', s => `${s.stable}/${scenarios.length}`]
];
const summaries = policies.map(([policy]) => summarize(policy));
get('export').addEventListener('click', () => {
  const report = policies.map(([policy], i) => ({
    policy, summary: summaries[i], scenarios: scenarios.map(scenario => ({
      id: scenario.id, runs: Array.from({ length: variants }, (_, trial) => run(scenario, policy, trial))
    }))
  }));
  const url = URL.createObjectURL(new Blob([JSON.stringify({ synthetic: true, report }, null, 2)], { type: 'application/json' }));
  const link = node('a', '');
  link.download = 'voice-agent-evaluation.json';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
for (const [name, value] of metrics) {
  const row = node('tr', '');
  row.append(node('td', name), ...summaries.map(summary => node('td', value(summary))));
  get('metrics').append(row);
}

function render() {
  const position = Number(slider.value);
  get('clock').textContent = seconds(position) + ' / ' + seconds(Number(slider.max));
  compare.replaceChildren(...traces.map(({ name, result }) => {
    const card = node('article', '', 'trace');
    card.append(node('h3', name));
    const complete = position >= result.events.at(-1).at;
    const verdict = result.falseConfirmation ? 'False confirmation' :
      result.calendar.length > 1 ? 'Duplicate booking' : outcomeLabels[result.outcome];
    card.append(node('div', complete ? verdict : 'Call in progress',
      'outcome' + (complete ? (result.workflowPass ? ' good' : ' bad') : '')));
    const calendar = complete
      ? `${result.before} → ${result.calendar.join(' + ')} · ${result.writes} writes`
      : 'Starting slot · ' + result.before;
    card.append(node('p', calendar, 'calendar'));
    if (complete && !result.workflowPass) {
      card.append(node('p', 'Expected · ' + outcomeLabels[result.expectedOutcome], 'muted'));
    }
    const events = node('ol', '', 'events');
    for (const event of result.events.filter(event => event.at <= position)) {
      const row = node('li', '', event.kind);
      row.append(node('time', seconds(event.at)), node('strong', event.actor), node('span', event.text));
      events.append(row);
    }
    card.append(events);
    return card;
  }));
}

function stop() {
  cancelAnimationFrame(frame);
  frame = undefined;
  play.textContent = 'Play timeline';
}

function loadScenario() {
  stop();
  const scenario = scenarios.find(candidate => candidate.id === select.value);
  traces = policies.map(([policy, name]) => ({ name, result: run(scenario, policy, Number(trial.value)) }));
  slider.max = Math.max(...traces.map(trace => trace.result.events.at(-1).at));
  slider.value = slider.max;
  render();
}

select.addEventListener('change', loadScenario);
trial.addEventListener('change', loadScenario);
slider.addEventListener('input', () => { stop(); render(); });
get('full').addEventListener('click', () => { stop(); slider.value = slider.max; render(); });
play.addEventListener('click', () => {
  if (frame !== undefined) { stop(); return; }
  const from = Number(slider.value) === Number(slider.max) ? 0 : Number(slider.value);
  const start = performance.now();
  play.textContent = 'Pause';
  function tick(now) {
    slider.value = Math.min(Number(slider.max), from + (now - start));
    render();
    if (Number(slider.value) < Number(slider.max)) frame = requestAnimationFrame(tick);
    else stop();
  }
  frame = requestAnimationFrame(tick);
});

loadScenario();
