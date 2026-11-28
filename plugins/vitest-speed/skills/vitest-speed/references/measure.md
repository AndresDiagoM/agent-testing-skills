# Measure first, then diagnose each file

Evidence: one project (a Next.js app with 229 test files, 3,185 tests), Vitest 4.1.12, Node 24.11.0, Windows 11, jsdom 27, 4 workers. Where a number comes from somewhere else, the text says so.

## Read the end of a run

```
 Test Files  229 passed (229)
      Tests  3185 passed (3185)
   Duration  434.78s (transform 16.04s, setup 1.27s, import 555.29s, tests 718.64s, environment 360.52s)
```

- `Duration` is the wall time you wait. The five buckets are summed over every worker, so they add up to more than wall: 1,652 s of worker time for 436.7 s of wall with 4 workers (median of three runs).
- Use wall for "did it get faster". Use the buckets for "where does the time go".
- The totals in the first two lines are part of the result. A change that lowers them is not a speed-up (`experiment-protocol.md`).

| Bucket | What it is | Lever that attacks it |
|---|---|---|
| `tests` | the test bodies: renders, queries, waits | C (timers), A (a rule tested through renders) |
| `environment` | booting jsdom or happy-dom per file | B (`vmForks`) |
| `import` | loading the code under test | B (`vmForks`); barrel files and `deps.optimizer` were not measured here |
| `transform`, `setup` | Vite transform, setup files | none seen to matter |

## Per-file times

- The Vitest cache holds one entry per file: `node_modules/.vite/vitest/<hash>/results.json` (`duration`, `failed`). `scripts/rank-tests.mjs` reads it.
- For per-test times run `--reporter=default --reporter=json --outputFile.json=base1.json`. `rank-tests.mjs --report base1.json` reads that too.
- In the suite measured, the top 20 files were about half of the time (from the project's earlier analysis, not re-measured here). Start there.

## Diagnose one heavy file

1. Run it alone, twice: `node node_modules/vitest/vitest.mjs run <file> --maxWorkers=1 --reporter=default --reporter=json --outputFile.json=base1.json`. Note node process count and CPU % before each run.
2. Split its `Duration` into tests, import and environment.
3. Find the floor: the fastest test that renders. If it is close to a delay in the component, the floor is a timer.
4. Count the waits: `node scripts/rank-tests.mjs <package>` as a screen, then `node scripts/timer-audit.mjs run <file>` for timers fired (`lever-c-waits.md`).
5. Pick the lever from the table in `SKILL.md`, or stop.

Three files from the evidence, each run alone with `--maxWorkers=1` on a quiet machine:

| File | What the time was | Verdict |
|---|---|---|
| A selection screen, 101 tests | Duration 88 s: tests 78.4 s, import 7.1 s, environment 2.0 s. Fastest render test 288-335 ms, with a 250 ms debounce inside it. 190 debounced requests and 20 `pause(400)` explained about 74 % of the tests bucket | lever C paid (-45 to -52 % of the bucket) |
| A wizard, 116 tests | 51 s wall, 43 s in tests. Median test 396 ms. 26 of 116 tests touch any timer; only 27 of 211 debounce timers fired | lever C about 10 %: not applied |
| An import-confirmation card, 44 tests | 16.5 s wall: tests 10.5 s, import 4.0 s. Median test 228 ms, flat. Its one timer (350 ms) fired in 2 tests | no lever: the cost is renders and queries |

A suite-wide average per jsdom test (about 1.22 s in the one suite where it was computed) did not describe the heaviest file: there a render cost about 11 ms and the rest was waiting. Diagnose the file, not the average.

## A quiet machine, or it does not count

- Before each run record the node process count and CPU %. `scripts/bench-cell.mjs` does it and refuses to start with more than 12 node processes or CPU above 40 % (defaults tuned on one machine; `--max-node`, `--max-cpu`).
- Load moves wall time a lot. The same baseline took 88 s and 114 s in one pilot. The same command went from 38 s to 73 s when other agents started. Wall time varied by 30 to 50 % between identical runs.
- A run under load is labelled `underLoad` and never decides a change.
- For a change of a few seconds, wall time cannot show it. Compare per-test durations of the changed tests against the unchanged ones: in the lever A pilot the 89 unchanged tests summed 73.0 s and 94.3 s before, 87.6 s and 98.0 s after, so the machine got slower while the changed tests got cheaper.
- The cleanest comparison is a paired run: old file and new file back to back at the same load.

## Fresh worktree

Build the workspace packages before measuring or typechecking (the repo's own build, for example turbo `^build`). Without it, imports fail and the baseline is invalid (`windows-notes.md`).
