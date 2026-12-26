# Lever C: cut real waiting without weakening a test

Use it when a heavy file is slow because it WAITS: a debounce, fixed pauses (`pause(400)`, `sleep`, `new Promise(r => setTimeout(r, N))`), `waitFor` polling. Evidence: one project, Vitest 4.1.12, jsdom, Node 24.11.0, Windows, each file run alone with `--maxWorkers=1`.

## What paid and what did not

| File (tests) | Waiting found | Result |
|---|---|---|
| Selection screen (91) | 250 ms debounce passed 190 times, plus 20 `pause(400)` | Applied. Tests bucket 94 s to 45 s at equal load (CPU 67-68 %), wall 110 s to 63 s. At the lowest load, tests bucket about 76 s to 42 s and wall 84 s to 54 s. Honest range: -45 to -52 % of the bucket, -36 to -43 % of wall. 5 of 5 final runs green |
| Plan screen (39) | 220 ms debounce before each compute call, 79 calls | Applied. Idle pair: tests bucket 32.1 s to 23.5 s (-27 %), wall 35.9 s to 27.2 s (-24 %). Bound was 17.4 s; got 8.7 s, because part of each wait overlaps CPU work. 5 of 5 flakiness runs green |
| Wizard (116) | 250 ms debounce in a child component: 211 timers created, only 27 fired. Raw waits of 60, 80 and 400 ms. One 1,500 ms wait | Not applied. A throwaway mock gave -4.3 s of 43 s (-10 %), below the 20 % bar. The 1,500 ms one needs a production change |
| Import card (44) | 350 ms search debounce: 2 created, 2 fired | No change. 0.7 s of 10.5 s (6.7 %) |

The same fix gave -45 % in one file and -10 % in another. Diagnose first.

## Diagnose: fired, not created

A debounce timer is created on every keystroke or render and most are cleared before they fire. Counting created timers over-states the waiting.

1. Screen: `node scripts/rank-tests.mjs <package>`. It follows imports (4 levels by default) and reads `setTimeout`, `debounce`, `useDebounce*` and constants, with multi-line bodies. It can only rule files OUT.
2. Audit: `node scripts/timer-audit.mjs run <test file> --cwd <package>`. One run, `--maxWorkers=1`. It prints per delay: created, fired, cleared, and how many tests fired one. Then:
   - the bound: fired x delay, summed as if sequential and capped at each test's own duration, as a share of the sum of test durations;
   - how many tests touch a timer at all, and what the others cost.
3. Decide with the bar. Under 20 % of the file's test time: stop and say so. At 20 % or more: try one change. The 20 % bar is the one used on the wizard, plan and import-card files. The first pilot's draft checklist said "about 40 %" as the stop point. One project: treat both as working bars.

Reading an audit (typical rows): `0 ms` timers are React and UI libraries, not waiting. `1000 ms` created and never fired is the Testing Library `waitFor` timeout. `50 ms` interval is its polling. Neither is a wait you can remove.

How the bound compared with what was measured: Selection 190 x 250 ms = 47.5 s of 75 s (63 %), measured -45 to -52 %. Plan 17.4 s, measured 8.7 s. Wizard 6.8 s for the 250 ms part, measured 4.3 s. Expect the real gain to be somewhere between half and all of the bound.

Without the scripts (the manual method; the evidence used a temporary wrapper of `setTimeout` that counted per test): in a setup file, wrap `setTimeout` and `clearTimeout`, count per delay the timers created, fired (the wrapped callback ran) and cleared, keyed by test name from a `beforeEach`, and join with the per-test durations of the JSON reporter. Remove the setup file afterwards. `timer-audit.mjs` automates exactly this.

## Choose: fake timers first where they are simple, else a shorter delay

| The file | Use |
|---|---|
| Drives the component with `fireEvent`, waits with `pause(N)` or a few `waitFor`, and its requests are stubs (promises, no real I/O) | Fake timers |
| Uses `userEvent`, `findBy*` or many `waitFor`, or needs real I/O or a clock that moves by itself | A shorter delay (next section) |

Fake timers need no production change: the component keeps its real delay, the pauses keep their numbers, and there is no mocked constant to pin.

```ts
// AddressField.test.tsx  (the app waits 300 ms; the old pause was 450 ms of real time)
const pause = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })
```

- `waitFor` and `findBy*` do not move Vitest's fake clock: in a small test both hung until the test timeout. Replace each one with `await pause(N)` and a direct assertion. `useFakeTimers({ shouldAdvanceTime: true })` makes `waitFor` pass, but the clock then runs in real time and the wait is back.
- A test that proves nothing happens still advances the clock past the delay before it asserts.
- Two checks that real time made expensive are now free. The exact delay: `await pause(299)`, no call; `await pause(1)`, one call. A burst with time between the keys (`await pause(100)` after each): one call at the end. In a small test both failed when the delay was set to 0 and when it was doubled.
- The mutation checks below apply here too.

Evidence: one small synthetic file, Vitest 4.1.12, jsdom, one worker, three interleaved rounds on a busy machine (CPU 27-100 %, so read the order, not the size). Sum of test durations: 4.4-5.3 s before, 0.84-1.01 s with a shorter delay, 0.30-0.40 s with fake timers, same order in every round. Wall time was mostly start-up. 13 fake-timer rewrites of that file written by agents were all green and all caught the first and third mutations below plus "drop the stale-answer check".

## Make the delay overridable (when fake timers do not fit)

The delay must be a named exported constant in a module the component IMPORTS. A `vi.mock` of the component's own file does not change its internal bindings: in a small test project, with the constant inside the component file, 5 of 14 tests failed.

```ts
// lookup-timing.ts  (production change: a name for the literal; same value, same timer, same cleanup)
export const LOOKUP_DEBOUNCE_MS = 300
// AddressField.tsx:  setTimeout(async () => { ... }, LOOKUP_DEBOUNCE_MS)
```

```ts
// AddressField.test.tsx
// PRODUCTION DEBOUNCE REPLACED: the app waits 300 ms; these tests wait 20 ms. lookup-timing.test.ts pins 300.
const { DEBOUNCE_MS } = vi.hoisted(() => ({ DEBOUNCE_MS: 20 }))
vi.mock('./lookup-timing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lookup-timing')>()),
  LOOKUP_DEBOUNCE_MS: DEBOUNCE_MS,
}))
const settle = () => pause(Math.ceil(DEBOUNCE_MS * 1.5)) // the old pause was 450 ms: 450 / 300 = 1.5, same proportion
```

```ts
// lookup-timing.test.ts  (node environment: nothing else pins the real value once the mock is in)
it('the app waits 300 ms before each lookup', () => expect(LOOKUP_DEBOUNCE_MS).toBe(300))
```

20 ms was kept; 5 ms gave no measurable gain over 20 ms in the pilot, and a shorter delay makes a test that awaits between two edits more likely to split a burst.

## Replace each fixed pause, never delete one

Classify every `pause(N)`:

- **Wait for X** ("let the debounce flush, then continue"): use the signal if there is one (`waitFor` on the request count). If no request is sent (an invalid input is blocked), there is no signal: use the scaled wait.
- **Prove nothing happens** ("no request leaves"): use `settle()`, 1.6 x the shortened delay. Never delete it and never turn it into a `waitFor`: nothing to wait for, so the test would pass without testing.

Why the scaled wait is safe: the debounce timer is created inside the `act()` of the change, before `settle()` creates its own timer, and it is shorter. Timers run in order of expiry, so the debounce fires first even on a loaded machine. Fetch stubs and state updates are microtasks and finish before the `settle` timer.

Shorten a pause without shortening the delay, or the reverse, and the proof is gone.

## A shorter delay can weaken a test: re-run the mutation

In the plan screen a test did `await waitFor(() => expect(count).toBe(n0 + 1))` to prove "typing fast sends one call, not one per key". With the original 220 ms delay the mutation "remove `clearTimeout`" was caught 3 of 3 runs. After only shortening the delay to 20 ms it was caught 1 of 3: the `waitFor` passed as soon as it saw one new call, between the three calls. Fix: `await settle(); expect(count).toBe(n0 + 1)`. Caught 4 of 4, and the test fails in under 1 s instead of timing out at 30 s. It is stronger than before, not weaker.

Mutation checks to run against the FINAL test file, each reverted and compared with `cmp`:

| Mutation in the component | A named test must fail |
|---|---|
| remove `clearTimeout(timer)` | the "one request, not one per key" test |
| remove `controller.abort()` | the "slow answer to an older search does not replace the newer one" test |
| remove the early return that blocks an invalid input | the "bad value sends nothing" tests (the negative waits) |

Then 5 runs in a row, all green.

## Not safe, or not tried

- Deleting a negative `pause`, or turning it into a `waitFor`.
- Moving the delay to 0: `setTimeout(0)` still races with awaits between edits.
- `isolate: false` or any retry or timeout change to hide a race.
- Fake timers in a big file full of `findBy*`, `waitFor` or `userEvent`: not tried. In the selection screen about 4.4 s of timers were left after the debounce change (10 % of 42-45 s), so the expected gain was 10 % at a real risk of flakiness.
- Editing with `sed -i` on Windows: it dropped the CRLF line endings of one test file. Edit with the editor tool or Python, and check `git diff --stat`.

## Per file checklist

1. Run the file twice alone; save per-test durations; note CPU %.
2. Find the delays (component and imports) and count the waits (`rank-tests`, then `timer-audit`).
3. Bound under 20 %: stop and report.
4. Choose. Fake timers: fake the clock, make `pause` advance it, replace each `waitFor`. Shorter delay: export the constant (flag it as a production change), add the pin test, mock it with `vi.mock` + `vi.hoisted`.
5. Run the file: same tests, same `expect` count.
6. Shorter delay only: replace each pause by class.
7. Mutation checks; restore; `cmp`.
8. Paired measurement at the same load, 3 pairs if you can; report the load next to every number.
9. 5 runs in a row, green.
10. Typecheck and lint the repo's way (turbo with deps built), then the formatter.

## Not verified

The share of the remaining 42-45 s in the first file that is `findBy*` versus React work versus role queries (one loaded instrumented run). Behaviour inside a 4-worker run (only accidental load). Fake timers on a large real file, and with `userEvent`. That 20 ms holds on a much slower CI machine (the ordering argument says yes). Runtime `expect` counts (only static counts were compared). `timer-audit.mjs` itself was verified on small fixtures with Vitest 4.1.12, not on the project of the evidence, and not with pnpm.
