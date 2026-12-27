# Voice agent replay lab

A regression evaluation pipeline for a voice agent that reschedules appointments. Compare a baseline policy and a policy that checks calendar state, carries an idempotency key across retries, and hands off when the result is uncertain.

## Run

Open `index.html` in a browser. Choose a scenario and timing variant to compare both traces. Download evaluation JSON to inspect every run. No packages, API keys or server are required.

Run `node test.cjs` to verify the evaluation fixtures. The Vercel build runs the same tests.

## Scenario coverage

| Area | Cases |
|---|---|
| Speech and intent | Clean call, mid-sentence pause, background voice, caller corrects the slot, ambiguous time zone, caller withdraws |
| Booking policy | Unverified caller, slot taken between availability check and write |
| Integration | Timeout before commit, timeout after commit, connection reset and duplicate retry, a delayed in-flight write, rate limiting, malformed response, calendar outage |

Each policy gets the same 15 cases and eight deterministic timing variants per case. The mock calendar exposes writes, stored slots, delayed commits, operation keys, and a read endpoint. The evaluator inspects the final calendar, the state when a confirmation was spoken, and the agent’s reported outcome.

## Metrics

| Metric | Calculation |
|---|---|
| Verified reschedules | Successful scheduled change, exactly one write and no false confirmation, divided by booking cases |
| False confirmations | Agent said the change succeeded when its statement, calendar state, or caller’s expected outcome disagreed |
| Duplicate bookings | More than one stored booking after pending writes finish |
| Premature interruptions | Response started during a mid-turn pause |
| P90 response latency | Nearest-rank 90th percentile of simulated time from caller completion to the agent’s next response |
| Consistency across variants | Scenarios with the expected final state and outcome in every timing variant |

References: [Sierra’s τ-bench](https://arxiv.org/abs/2406.12045) for final state and repeated runs, [Full-Duplex-Bench v3](https://arxiv.org/abs/2604.04847) for turn-taking and multi-step tool use, and [Retell’s latency metrics](https://retellai.mintlify.app/reliability/check-actual-latency) for response latency.

## Use it as a release check

1. Define accepted end states and critical failures for each caller intent.
2. Run the same cases against the current agent and the candidate version, with a fresh sandbox booking for each run.
3. Collect timed speech events, tool requests and responses, and the final booking records.
4. Block promotion on false confirmations, duplicate bookings or unauthorized writes. Review latency and interruption changes against a measured baseline.
5. Save failing traces as regression fixtures, fix the behavior, and rerun before promotion.

This independent prototype uses scripted agents, synthetic clinic records and a virtual clock. Its results demonstrate the evaluation method. Integrating with staging would require an agent adapter, audio fixtures, isolated test bookings and trace collection. The two policies are intentionally illustrative.
