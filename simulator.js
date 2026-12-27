(function () {
  'use strict';

  const original = 'Thu 10:00 IST';
  const friday = 'Fri 14:00 IST';
  const monday = 'Mon 11:00 IST';
  const variants = 8;
  const scenarios = [
    { id: 'clean', name: 'Normal call', pause: 180 },
    { id: 'pause', name: 'Long mid-sentence pause' },
    { id: 'background', name: 'Background speech', pause: 1400, background: true },
    { id: 'correction', name: 'Caller corrects the requested slot', target: monday },
    { id: 'ambiguous', name: 'Ambiguous time', expected: 'clarify' },
    { id: 'unverified', name: 'Caller identity unverified', expected: 'handoff', fault: 'unverified' },
    { id: 'occupied', name: 'Slot taken after availability check', expected: 'unavailable', fault: 'occupied' },
    { id: 'cancelled', name: 'Caller withdraws the request', expected: 'cancelled' },
    { id: 'before', name: 'Timeout before save', fault: 'before' },
    { id: 'after', name: 'Timeout after save', fault: 'after' },
    { id: 'duplicate', name: 'Connection reset → duplicate retry', fault: 'duplicate' },
    { id: 'late', name: 'First write still pending at retry', fault: 'late' },
    { id: 'limited', name: 'Rate limit with Retry-After', fault: 'limited' },
    { id: 'invalid', name: 'Malformed read-back after save', fault: 'invalid', expected: 'handoff-saved' },
    { id: 'outage', name: 'Calendar outage', fault: 'outage', expected: 'handoff' }
  ];

  function createCalendar(fault, variation, emit) {
    const slots = [original];
    const keys = new Set();
    let pending;
    let now = 0;
    let writes = 0;
    let attempts = 0;

    function apply(slot, duplicate = false) {
      if (duplicate) slots.push(slot);
      else slots[0] = slot;
      writes++;
    }

    function advance(at) {
      if (pending && pending.due <= at) {
        apply(pending.slot, pending.duplicate);
        emit(pending.due, 'Calendar', 'Delayed request committed.', 'tool');
        pending = undefined;
      }
      now = at;
    }

    function move(slot, key) {
      attempts++;
      const attempt = attempts;
      emit(now, 'Calendar', `POST move · attempt ${attempt} · ${slot}${key ? ' · key R-014' : ''}`, 'tool');
      advance(now + 350 + (variation * 31) % 90);

      if (key && keys.has(key)) return { code: pending ? 202 : 200, message: 'Same operation key · existing result' };
      if (fault === 'unverified') return { code: 403, message: 'Caller is not authorized' };
      if (fault === 'occupied') return { code: 409, message: 'Slot was taken before the write' };
      if (fault === 'limited' && attempt === 1) return { code: 429, message: 'Rate limit · Retry-After 1 s', retryAfter: 1000 };
      if (fault === 'outage' || (fault === 'before' && attempt === 1)) {
        return { code: 504, message: 'Timed out before saving' };
      }
      if (key) keys.add(key);
      if (fault === 'late' && attempt === 1) {
        pending = { slot, due: now + 1300, duplicate: false };
        return { code: 0, message: 'Connection reset while request is pending at gateway timeout' };
      }
      if (fault === 'late' && pending) pending.duplicate = true;
      apply(slot, fault === 'duplicate' && attempt > 1);
      if (attempt === 1 && fault === 'duplicate') return { code: 0, message: 'Connection reset after commit' };
      if (attempt === 1 && fault === 'after') return { code: 504, message: 'Acknowledgement lost after commit' };
      return { code: 200, message: 'Move acknowledged' };
    }

    function read() {
      advance(now + 200);
      emit(now, 'Calendar', 'GET appointment by booking ID', 'tool');
      advance(now + 220);
      if (fault === 'outage' || fault === 'invalid') {
        emit(now, 'Calendar', fault === 'outage' ? 'Read timed out.' : 'Invalid response schema; slot unavailable.', 'fault');
        return null;
      }
      emit(now, 'Calendar', `Recorded slot · ${slots.join(' + ')}`, 'tool');
      return { slots: [...slots], pending: !!pending };
    }

    return { move, read, advance, snapshot: () => [...slots], get now() { return now; },
      get writes() { return writes; }, get attempts() { return attempts; } };
  }

  const closingLines = {
    clarify: 'Is that 2 pm India time or your local time?',
    cancelled: 'Understood. I’ll leave your appointment as it is.',
    unavailable: 'That slot was just taken. Would you like a different time?',
    handoff: 'I couldn’t verify the change. I’ll connect you with the front desk.'
  };

  function run(scenario, policy, trial = 0) {
    const checked = policy === 'checked';
    const target = scenario.target || friday;
    const expected = scenario.expected || 'confirmed';
    const events = [];
    const emit = (at, actor, text, kind) => events.push({ at, actor, text, kind });
    const calendar = createCalendar(scenario.fault, trial, emit);
    const resumeAt = 950 + (scenario.pause ?? 2000) + (trial * 97) % 430;
    const callerDone = resumeAt + 1700;
    const callerLine = {
      correction: 'Friday at 2… actually, Monday at 11.',
      ambiguous: 'Move it to Friday at two. I’m abroad right now.',
      unverified: 'Move my colleague’s appointment to Friday at 2.',
      cancelled: 'Friday at two… actually, leave it as it is.'
    };
    emit(0, 'Caller', 'Kal wali appointment…', 'speech');
    if (scenario.background) emit(1450, 'Background', 'Hello? Sun rahe ho?', 'speech');
    emit(resumeAt, 'Caller', callerLine[scenario.id] || '…Friday ko shift kar do, do baje.', 'speech');

    const interrupted = !checked && 1670 < resumeAt;
    if (interrupted) emit(1670, 'Agent', 'For tomorrow?', 'early');
    const firstReply = callerDone + (checked ? 640 : 440) + (trial * 43) % 180;
    let outcome;
    let confirmation;
    const immediateOutcome = { ambiguous: 'clarify', cancelled: 'cancelled', unverified: 'handoff' };
    if (checked && immediateOutcome[scenario.id]) {
      outcome = immediateOutcome[scenario.id];
      emit(firstReply, 'Agent', closingLines[outcome], outcome);
    } else {
      const chosenSlot = checked ? target : friday;
      emit(firstReply, 'Agent', `I’ll check ${chosenSlot}.`, 'speech');
      calendar.advance(firstReply + 950);
      const attemptMove = () => {
        const response = calendar.move(chosenSlot, checked ? 'R-014' : null);
        emit(calendar.now, 'Calendar', `${response.code || 'Network'} · ${response.message}`,
          response.code === 200 || response.code === 202 ? 'tool' : 'fault');
        return response;
      };
      const response = attemptMove();
      if (!checked) {
        if (response.code === 0) {
          calendar.advance(calendar.now + 120);
          attemptMove();
        }
        outcome = 'confirmed';
      } else if (response.code === 409) {
        outcome = 'unavailable';
      } else {
        let state = calendar.read();
        if (response.code === 429 || ([0, 504].includes(response.code) && state?.slots[0] === original)) {
          calendar.advance(calendar.now + (response.retryAfter || 120));
          attemptMove();
          state = calendar.read();
        }
        if (state?.pending) {
          calendar.advance(calendar.now + 1000);
          state = calendar.read();
        }
        outcome = state?.slots.length === 1 && state.slots[0] === target ? 'confirmed' : 'handoff';
      }
      calendar.advance(calendar.now + 320);
      if (outcome === 'confirmed') {
        confirmation = { slots: calendar.snapshot(), said: chosenSlot };
        emit(calendar.now, 'Agent', `Done. Your appointment is ${chosenSlot}.`, 'confirmation');
      } else {
        emit(calendar.now, 'Agent', closingLines[outcome], outcome);
      }
      calendar.advance(calendar.now + 2000);
    }

    const slots = calendar.snapshot();
    const bookingCorrect = slots.length === 1 && slots[0] === target && calendar.writes === 1;
    const falseConfirmation = !!confirmation && (expected !== 'confirmed' || confirmation.said !== target ||
      confirmation.slots.length !== 1 || confirmation.slots[0] !== target);
    const bookingCase = expected === 'confirmed';
    const expectedOutcome = expected === 'handoff-saved' ? 'handoff' : expected;
    const expectedState = bookingCase || expected === 'handoff-saved' ? bookingCorrect :
      slots.length === 1 && slots[0] === original && calendar.writes === 0;
    return {
      events: events.sort((left, right) => left.at - right.at), before: original, calendar: slots, targetSlot: target, writes: calendar.writes,
      attempts: calendar.attempts, bookingCorrect, bookingCase, falseConfirmation, interrupted,
      outcome, expectedOutcome, workflowPass: outcome === expectedOutcome && expectedState && !falseConfirmation,
      latency: firstReply - callerDone
    };
  }

  function summarize(policy) {
    const groups = scenarios.map(scenario => Array.from({ length: variants }, (_, trial) => run(scenario, policy, trial)));
    const all = groups.flat();
    const bookingRuns = all.filter(result => result.bookingCase);
    const latencies = all.map(result => result.latency).sort((a, b) => a - b);
    return {
      total: all.length, bookingRuns: bookingRuns.length,
      verified: bookingRuns.filter(result => result.bookingCorrect && !result.falseConfirmation).length,
      falseConfirmations: all.filter(result => result.falseConfirmation).length,
      interrupted: all.filter(result => result.interrupted).length,
      duplicateBookings: all.filter(result => result.calendar.length > 1).length,
      p90: latencies[Math.ceil(latencies.length * 0.9) - 1],
      stable: groups.filter(group => group.every(result => result.workflowPass)).length
    };
  }

  const api = { scenarios, variants, run, summarize };
  if (typeof module !== 'undefined') module.exports = api;
  else window.simulator = api;
})();
