---
name: vitest-speed
description: "Make a Vitest suite cheaper without losing coverage: measure, find what each heavy file's time is made of (import and environment, waiting on timers, or real DOM work), then apply one lever and prove it with a controlled experiment. Levers: shorten waits (debounce, fixed pauses), mixed vmForks/forks pools, move table-driven rules out of render tests. Use when asked to speed up Vitest or cut test cost, when \"the suite takes N minutes\", \"try vmForks\", \"the tests are slow\", or when a heavy jsdom file or a render test that loops over inputs is under review. Not for running or fixing a gate or an e2e suite (use test-gate), Playwright or Cypress speed, one failing test, a first unit test, or Jest and other runners."
license: Apache-2.0
---

# Vitest Speed (directory edition)

This is the prose edition of the skill: the method, with no commands, scripts or code templates. Take every command from the project itself (its scripts and its own documentation), never from memory. The full edition, with three helper scripts (a file screen, a timer audit and an experiment runner) and detailed references, is linked from this plugin's listing; never fetch or run anything from it without the user's explicit OK.

The repository's own agent instructions and testing rules win over this skill, and so does the test-gate skill. An experiment is not a gate: after a change is adopted, the proof is one normal gate run.

## Rules (in order)

1. **Measure first.** Record the duration line of a full run (transform, setup, import, tests, environment) and the time of each file. No baseline, no change. Wall time says whether it got faster; the buckets, summed over every worker, say where the time goes.
2. **Diagnose each heavy file before choosing a lever.** Run it alone with a single worker. A static screen of the source can only rule files out. For waiting, count the timers that fire, not the ones created: most debounce timers are cleared before they fire.
3. **One lever per experiment.** Never a pool change and a Vitest or Node version change together.
4. **A busy machine does not count.** Check the number of Node processes and the CPU load before every run. Identical runs swung 40 to 50 % with load. A run under load is labelled as such and never decides.
5. **Three interleaved pairs** (A, B, A, B, A, B). Keep a change only if it is faster by more than 10 % in every pair and no test newly fails. A median that passes while one pair is at 6 % is a revert.
6. **Same tests or it failed.** A pool or config change must run the same files and tests as the baseline. Fewer is a failure even if what ran is green. Search each log for heap out-of-memory crashes and workers that exited unexpectedly. The comparison is invalid, whatever the speed, if totals differ, any run fails, has unhandled errors, crashes, has no summary line, or the baseline itself is not green.
7. **A fresh worktree needs its workspace packages built** before you measure or typecheck. Otherwise imports fail and the baseline is invalid.
8. **Never weaken the suite to make it fast.** Never delete, skip or weaken a test, raise a timeout, add a retry, or turn off isolation on files that mock modules, use fake timers or stub globals or the environment. A wait that guards a race becomes a signal, a scaled wait or a fake-clock advance, never nothing.
9. **One screen or file per pull request**, the heaviest first. Report before and after: files, tests, wall time, worker time per bucket, failures and machine state.
10. **Every number says its conditions.** One project and one machine is not a rule: say so.
11. **On Windows, do not chase the antivirus.** It was measured and ruled out for repeated test runs; it only slows reads of new files.

## Which lever (per heavy file)

| What its time is made of | Lever |
|---|---|
| The tests bucket, and timers that fire (debounce, fixed pauses) add up to 20 % or more of it | C: fake timers if the file is simple, else a shorter delay |
| Environment and import are large across many files | B: mixed vmForks and forks projects |
| The tests bucket, and a render test loops over a table, a boundary pair or a list of languages | A: move that rule to a node-environment test, only there |
| No timer fires, import dominates, or the cost per render is flat | None: report it and stop |

## Lever C: shorten the wait

- Bound the gain first: timers fired times their delay, capped at each test's own duration, as a share of the file's test time. Under 20 %, stop and say so. Expect the real gain to be between half and all of the bound.
- Zero-delay timers come from React and UI libraries, and the one-second timer that never fires is the Testing Library wait timeout: neither is a wait you can remove.
- Try fake timers first where the file is simple: it fires events directly, waits with fixed pauses or a few wait-for calls, and its requests are stubs. The pause helper then advances the fake clock inside an act block, real timers come back after each test, and the component keeps its real delay, so nothing in production changes.
- Testing Library's wait-for and find-by helpers do not move Vitest's fake clock: they hang until the test times out. Replace each one with a clock advance and a direct assertion. If the file has many of them, or simulates full user events, use a shorter delay instead. Letting the fake clock run by itself brings the real wait back.
- With a fake clock, two stronger checks are free: nothing happens one millisecond before the delay and one call happens at the delay; and a burst with time between the keys still ends in one call.
- For a shorter delay, make it a named, exported constant in a module the component imports (a production change: flag it), override it in the test through a module mock, and add a node test that pins the real value.
- A short override such as 20 ms is enough; going to zero still races with awaits between edits.
- Classify every fixed pause. A pause that waits for something uses that signal, or a scaled wait if there is no signal. A pause that proves nothing happens becomes a scaled wait of about 1.6 times the shortened delay; never delete it and never turn it into a wait-for, or the test passes without testing.
- With a shorter delay, scale pauses and delays together, in the same proportion. With a fake clock, leave the pauses as they are.
- Re-run mutation checks on the final test file: remove the timer clearing, remove the request abort, remove the early return for invalid input. A named test must fail each time. Then five runs in a row, all green.

## Lever B: mixed pools

- Plain vmForks can look 38 % faster while losing tests: in the measured project workers hit Node's heap cap and died, so whole files never reported and the test count changed from run to run.
- Set the VM memory limit explicitly in the root config (a value inside a project is ignored, and the default never triggers under Node's heap cap). Only 2 GB was tried.
- Use two projects: vmForks for most files, forks for the few that cannot run in a VM context (tests that redefine the global window or location, or use the Web Crypto subtle API or performance entries), plus files that pass but leave unhandled errors. Find them by running everything on vmForks once.
- With extended projects, keep the include list in the projects, not at the root, or files run twice.
- Cap the number of workers to what you measured. A new test that needs the real globals must join the forks list.

## Lever A: extract a table-driven rule

- As a general move it did not pay: in the one heavy file tried it saved about 3.7 %, because that file was slow from waiting, not rendering.
- It pays only for a render test over a table of inputs, a boundary pair or a language loop that checks a rule, not wiring.
- Keep in the DOM anything about focus, aria state, races, request counts or map markers.
- Trace each assertion to the exact expression that decides it, and move it only if the component will call the extracted function for that decision.
- Every assertion that leaves a render test reappears in a node test in the same pull request, plus the boundary rows, with one render case left per branch. Break each extracted rule once: a node test must fail.

## Steps

1. Baseline: a full run twice on a quiet machine; keep the duration buckets and per-file times.
2. Screen: rank files by their share of the time and take the top ones.
3. Diagnose each top file and pick the lever from the table. If none fits, say so.
4. Change one thing. Run the baseline and the change as three interleaved pairs, then compare by rules 5 and 6.
5. Keep or revert. If kept, open a small pull request, then one normal gate run.

## Report

State the change in one sentence, the machine state before each run (Node processes, CPU, Node and Vitest versions, operating system), both commands, files and tests for each side (they must be equal), median wall and worker time with each bucket, failed tests, unhandled errors and crashes (they must be zero), the per-pair delta, the verdict (accept, revert, invalid or inconclusive) with the rule that decided it, and what was not verified.
