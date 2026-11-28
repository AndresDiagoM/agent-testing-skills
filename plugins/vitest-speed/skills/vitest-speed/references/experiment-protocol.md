# Experiment protocol: one change, three interleaved pairs, same tests

An experiment is not a gate. Its JSON files are not gate evidence (`test-gate` owns that). After a change is adopted, the proof is one normal gate run.

## A cell

A cell is one command run several times. A change is one A cell (baseline) against one B cell (the change), nothing else different.

```
node scripts/bench-cell.mjs forks   "node node_modules/vitest/vitest.mjs run --maxWorkers=4 --pool=forks"   1 --out vitest-speed
node scripts/bench-cell.mjs mixed   "node node_modules/vitest/vitest.mjs run --maxWorkers=4"                  1 --out vitest-speed
# repeat the two lines above twice more: forks, mixed, forks, mixed, forks, mixed
node scripts/bench-cell.mjs --compare vitest-speed/forks.json vitest-speed/mixed.json
```

- Each call appends one run to `<out>/<label>.json` and saves the full log next to it, so interleaving is just the order of calls.
- Per run it records: wall time, exit code, node process count and CPU % before, `underLoad`, the files and tests lines (passed, failed, skipped, total), `Errors`, the five `Duration` buckets, out-of-memory and `Worker exited` counts.
- It refuses to start on a busy machine (more than 12 node processes or CPU above 40 %, defaults tuned on one machine) unless `--allow-load`. Then the run is labelled `underLoad`.
- It runs the command you give it through a shell. Read the command before you run it. Add `vitest-speed/` to `.gitignore`.
- `peakNodeMemMbAllProcesses` is the peak sum over EVERY node process on the machine, other agents included: an order of magnitude only.

## The rules `--compare` applies

1. Valid first. The comparison is INVALID, whatever the speed, when:
   - the test totals or file totals differ between A and B, or between runs of the same cell;
   - any run has a failed test or file, a non-zero exit code, `Errors` (Vitest exits 1 on unhandled errors even when every test passed), an out-of-memory crash or a worker exit;
   - passed + failed + skipped is lower than the total in the summary: tests or files have no result;
   - a run has no summary line (killed, or crashed before printing it);
   - the baseline itself is not green.
2. Then the speed. ACCEPT only if, in every one of 3 pairs, wall time or worker time (sum of the buckets) is lower by MORE than 10 %. Pairs are run number 1 of A against run number 1 of B, and so on. A median that passes while one pair is at -6 % is a REVERT.
3. Fewer than 3 pairs, or a pair under load: INCONCLUSIVE (`--allow-load` turns the load into a warning). Runs not interleaved get a warning.

Exit codes: 0 ACCEPT, 1 REVERT, 3 INVALID, 4 INCONCLUSIVE, 2 usage error.

## Worked example: round 1 of the pool experiment

`forks` against plain `vmForks` on 229 files, 3,185 tests, 4 workers. Wall medians 436.7 s and 268.9 s (-38 %); pairs -53, -38, -38 %. The verdict is still INVALID, because `vmForks` ran 3,151 / 3,160 / 3,168 tests against 3,185, had 4 out-of-memory crashes per run and 10 failed tests. The first draft of the script printed only the failed counts per run: the missing tests were found by reading the JSON.

## Never mix

- A pool change and a Vitest or Node version change in one cell.
- Runs from different machine states in one comparison. A run under load is labelled and does not decide.
- A baseline from another day or another worktree state.

## A fresh worktree

The repo's own build of workspace packages first. One baseline of the pool experiment ran 630 s and 2,829 tests because 12 files failed at import: invalid, and it was not counted.

## Report template

```
Change: <one sentence, one lever>
Machine: <node processes, CPU % before each run, Node and Vitest versions, OS>   (one machine, one project)
Cells: A = <command>   B = <command>

| | A (baseline) | B | Delta |
| Files, tests (total) | | | must be equal |
| Wall, median of 3 (s) | | | |
| Worker time, median (s) | | | |
| transform / setup / import / tests / environment (s) | | | |
| Failed tests, unhandled errors, crashes | | | must be 0 |
Per-pair wall delta: x, y, z %   Pairs under load: none | n

Verdict: ACCEPT | REVERT | INVALID | INCONCLUSIVE, with the rule that decided it
Not verified: <what was not tried: other limits, watch mode, CI, coverage...>
```

State the count before and after for a lever A or C change (static `expect(` calls, tests), and run the mutation checks (`lever-c-waits.md`, `lever-a-extract-logic.md`).
