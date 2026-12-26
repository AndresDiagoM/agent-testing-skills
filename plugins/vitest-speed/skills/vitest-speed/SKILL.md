---
name: vitest-speed
description: "Make a Vitest suite cheaper without losing coverage: measure, find what each heavy file's time is made of (import and environment, waiting on timers, or real DOM work), then apply one lever and prove it with a controlled experiment. Levers: shorten waits (debounce, fixed pauses), mixed vmForks/forks pools, move table-driven rules out of render tests. Use when asked to speed up Vitest or cut test cost, when \"the suite takes N minutes\", \"try vmForks\", \"the tests are slow\", or when a heavy jsdom file or a render test that loops over inputs is under review. Not for running or fixing a gate or an e2e suite (use test-gate), Playwright or Cypress speed, one failing test, a first unit test, or Jest and other runners."
license: Apache-2.0
compatibility: "Vitest 4.x (measured on 4.1.12); Node 20+ for the optional scripts"
---

# Vitest Speed

Repo rules and `test-gate` win over this skill. An experiment is not a gate: after a change is adopted, the proof is one normal gate run.

## Rules (in order)

1. Measure first: the `Duration` line (transform, setup, import, tests, environment) and per-file times of a full run. No baseline, no change.
2. Diagnose each heavy file before choosing a lever: run it alone with `--maxWorkers=1`. `scripts/rank-tests.mjs` is a screen that only rules files OUT. For waiting, count timers FIRED, not created: `scripts/timer-audit.mjs`.
3. One lever per cell. Never a pool change and a version bump together.
4. A busy machine does not count: check node process count and CPU before every run. Identical runs swung 40-50 % with load.
5. Three interleaved pairs (A, B, A, B, A, B). Keep a change only if it is faster by more than 10 % in every pair and no test newly fails. Otherwise revert.
6. Same tests or it failed. A pool or config change must run the same files and tests as the baseline. Fewer is a failure even if what ran is green. Grep the log for `heap out of memory` and `Worker exited unexpectedly`. `scripts/bench-cell.mjs --compare` checks it.
7. A fresh worktree needs its workspace packages built before you measure or typecheck.
8. Never delete, skip or weaken a test, raise a timeout, add a retry, or use `isolate: false` on files with `vi.mock`, fake timers or stubs. A wait that guards a race becomes a signal, a scaled wait or a fake-clock advance, never nothing.
9. One screen or file per PR, the heaviest first. Report before and after: files, tests, wall, worker time per bucket, failures, machine state.
10. Every number says its conditions. One project and one machine is not a rule: say so.
11. Do not chase the antivirus on Windows: it was ruled out for repeated runs (`references/windows-notes.md`).

## Which lever (per heavy file)

| What its time is made of | Lever | Read |
|---|---|---|
| tests bucket, and timers FIRED (debounce, `pause(400)`) add up to 20 % or more of it | C: fake timers if the file is simple, else a shorter delay | `references/lever-c-waits.md` |
| `environment` and `import` large across many files | B: mixed `vmForks` + `forks` projects | `references/lever-b-pools.md` |
| tests bucket, and a render test loops over a table, a boundary pair or languages | A: move that rule to a `node` test (only there: as a general move it did not pay) | `references/lever-a-extract-logic.md` |
| no timer fires, or import dominates, or flat cost per render | none: report it and stop | `references/measure.md` |

## Steps

1. Baseline: full run twice on a quiet machine; save `Duration` and per-file times (`references/measure.md`).
2. Screen: `node scripts/rank-tests.mjs <package>`. Take the top files by share.
3. Diagnose each top file. Pick the lever from the table. If none fits, say so.
4. Change one thing. Run `scripts/bench-cell.mjs` for A and B, interleaved, then `--compare` (`references/experiment-protocol.md`).
5. Keep or revert by rules 5 and 6. If kept, open a small PR, then one normal gate run under `test-gate`.

## References (read only what the task needs)

| Task | File |
|---|---|
| Reading `Duration` and per-file times, the quiet-machine check | `references/measure.md` |
| Waits: debounce, `pause()`, `waitFor`, fake timers, the timer audit | `references/lever-c-waits.md` |
| `vmForks`, memory limit, forks-only files | `references/lever-b-pools.md` |
| A render test over a table of inputs | `references/lever-a-extract-logic.md` |
| Cells, 3 pairs, the 10 % rule, report template | `references/experiment-protocol.md` |
| Windows, worktrees, antivirus, line endings | `references/windows-notes.md` |
