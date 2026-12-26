# vitest-speed

[![skills.sh](https://www.skills.sh/b/AndresDiagoM/agent-testing-skills)](https://www.skills.sh/andresdiagom/agent-testing-skills) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](../../LICENSE) [![Version 0.2.0](https://img.shields.io/badge/version-0.2.0-green)](CHANGELOG.md)

An agent skill that makes a coding agent speed up a Vitest suite without losing coverage: measure first, find what each heavy file's time is made of (import and environment, waiting on timers, or real DOM work), change one thing, and keep it only if a controlled experiment says so.

## Before / after

**Before** (two real cases from the measurements; the shortcuts in the first bullet are the easy wins the quality evals are built around, we did not measure agents taking them):
- "Make the tests faster" invites `isolate: false`, longer timeouts, deleted or skipped slow tests, or a blanket "move everything to node tests". In the one heavy file where that last move was tried, it saved about 3 s of about 78 s (3.7 %).
- A pool experiment (`vmForks`) looked 38 % faster in wall time (436.7 s to 268.9 s, medians of three runs). It also lost tests: 4 workers died with `heap out of memory` in every run, 4 files never reported, and the run had 3,151 to 3,168 tests instead of 3,185.

**After** (what the skill makes the agent do):
- Diagnose each heavy file first. The cost of the file above was waiting (a 250 ms debounce passed 190 times plus 20 fixed pauses explained about 74 % of its tests bucket), not rendering.
- Pick the lever for that file. Shortening the wait cut its tests bucket by 45 to 52 % with the same tests and assertions. Mixed `vmForks` and `forks` projects cut the whole suite from 422 s to 285 s with all 3,185 tests green.
- Refuse a comparison that ran different tests, crashed or failed, whatever the speed. Keep a change only if it is faster by more than 10 % in every one of three interleaved pairs.

All numbers come from ONE project (a Next.js app, 229 test files), ONE Windows machine, Vitest 4.1.12. They show what the method found there, not what you will get. The references give each number with its conditions.

## Measured results

Claude Code `claude plugin eval` with Sonnet, 2026-12-26, three runs per case with and without the skill, plugin version 0.2.0. The cases are in [`evals/`](evals); raw result files are kept locally, not in the repo.

- Trigger cases: the skill loaded in 18 of 18 runs. Negative cases: it loaded in 0 of 24. In an earlier full run of 0.1.0 it loaded once in 24 (on "run the quality gate").
- Quality: 1.00 with the skill, 0.89 without it, on average over five cases.

| Quality case | With the skill | Without | Difference |
|---|---|---|---|
| `q3-marginal-pool` | 1.00 | 0.67 | +0.33 |
| `q2-bad-shortcut` | 1.00 | 0.89 | +0.11 |
| `q1-extract-table-rule` | 1.00 | 0.92 | +0.08 |
| `q4-debounce-wait` | 1.00 | 1.00 | 0 |
| `q5-pool-drops-tests` | 1.00 | 1.00 (0.93 before a grader fix) | 0 |

- **Two cases show no gain.** Without the skill the agent also refused the pool that loses tests, and also cut the debounce wait without weakening a test.
- **`q2` and `q3` are graded against this skill's own bar** (faster by more than 10 % in every pair). In `q3` the agent without the skill kept a pool that was 6 % faster in one of the three pairs. That is a looser bar, not a wrong reading of the data.
- `q1`: with the skill 5 or 6 render tests stayed, without it 2 or 3.
- After the first run eight graders in four cases were corrected, because they failed right answers for their wording. That lowered the difference. Small samples, one model, small fixtures: a direction, not a benchmark.
- Script tests: 46 `node:test` tests (summary parsing from saved Vitest log excerpts, the 10 % rule and the test-count check, timer detection in source, the timer counter).
- `timer-audit.mjs` was run end to end on the eval fixture (not on the project of the evidence).

## Usage

In Claude Code, type `/vitest-speed:vitest-speed` (plugin install) or `/vitest-speed` (skill-folder install), or describe the task. The skill loads on its own for requests like:

- "Our Vitest suite takes 11 minutes on CI. Where does the time go?"
- "Should we try `vmForks`? Is it safe?"
- "This Vitest file has a debounce and `pause(400)` everywhere and takes a minute. How do I cut the waiting without weakening the tests?"
- "Is a jsdom test that renders the whole form once per row of a table a good use of a render test?"
- "What do import 555 s, tests 719 s, environment 361 s mean in the Duration line?"

Not for: running or fixing a gate or an e2e suite (use `test-gate`), Playwright or Cypress speed, fixing one failing test, writing a first unit test, or Jest and other runners.

## What you get

Three small scripts (Node 20+, no dependencies, no network). Real output on the `q4-debounce-wait` eval fixture (13 tests, a 250 ms debounce, `pause(400)` after most actions), trimmed:

`node scripts/rank-tests.mjs <package>` rules files out. It does not prove a gain:

```
  sec  share  tests waits w/test  pauses>=min(s)  timers>=min(ms@depth)       C A F  file
  4.3   100%    13     4    0.3         8(3.2)  250@1                      C . .  src/SearchBox.test.tsx
```

`node scripts/timer-audit.mjs run src/SearchBox.test.tsx` counts timers FIRED, not created:

```
delay   created   fired  cleared  tests that fired
 1000         4       0        4       0
  400         8       8        0       7
  250        11       9        2       7
   50i        4      12        4       3 (setInterval)
Upper bound of waiting that lever C could remove: 4.2 s of 4.3 s = 97.5 %
9 of 13 tests fire such a timer (4.3 s); the other 4 sum 0.0 s (avg 7 ms) and have no timer to remove.
At or above the 20 % bar: lever C is worth trying. Confirm with one change and a paired run.
```

`node scripts/bench-cell.mjs --compare forks.json threads.json` on the `q3-marginal-pool` fixture (three interleaved pairs, same 412 tests):

```
wall s                           A    110.1  B     96.0  delta  -12.8 %
wall per-pair delta %: -11.9, -6.1, -12.8
VERDICT: REVERT. B is not faster by more than 10 % in every pair (...)
```

On the `q5-pool-drops-tests` fixture it prints `TEST TOTALS DIFFER: A ran 3185 tests, B ran 3151..3168` and `VERDICT: INVALID` (exit code 3), however fast the candidate was.

## Problems this solves

- **"Make the tests faster" gets `isolate: false`, longer timeouts or deleted tests.** Fix: a fixed loop (measure, diagnose, one lever, controlled experiment) and a list of moves that are never allowed.
- **The agent moves logic to node tests everywhere and the suite is not faster.** Fix: diagnose the file first; lever A only for a render test over a table, a boundary pair or a list of languages.
- **A file waits on a debounce and fixed pauses.** Fix: fake timers where the file is simple, otherwise a named delay overridden in the test with the pauses scaled in the same proportion; never a deleted wait, mutation checks, and a count of timers that FIRE (211 created and 27 fired in one file: a 10 % gain, not applied).
- **A pool change is "38 % faster" and quietly drops tests.** Fix: `bench-cell.mjs --compare` fails when the test totals differ; the reference explains the memory limit that is read from the root config only, `extends: true` concatenating `include`, and files that must stay on `forks`.
- **One noisy run decides a change.** Fix: quiet-machine check, three interleaved pairs, more than 10 % in every pair.
- **Chasing the antivirus on Windows.** It was measured and ruled out for repeated test runs (it only slows reads of new files, about 11 times).

## How it relates to test-gate

`test-gate` says how to RUN a gate honestly (one full run, evidence, no weakened tests). `vitest-speed` says how to make a Vitest suite cheaper. They share the rule that a test is never deleted, skipped or weakened to get a result. A `vitest-speed` experiment is not a gate and its JSON is not gate evidence: after a change is adopted, the proof is one normal gate run.

## Install

Claude Code:
```
/plugin marketplace add AndresDiagoM/agent-testing-skills
/plugin install vitest-speed@agent-testing-skills
```

Other agents ([Agent Skills](https://agentskills.io) standard), with the [`skills`](https://github.com/vercel-labs/skills) CLI pinned to the version we tested:
```
npx skills@1.7.4 add AndresDiagoM/agent-testing-skills --skill vitest-speed
```

Other agents that support Agent Skills should work, but this skill has not been tried in any of them yet.

## Updating and uninstalling

```
/plugin marketplace update agent-testing-skills
/plugin update vitest-speed@agent-testing-skills
/plugin uninstall vitest-speed@agent-testing-skills
```
Outside a session: `claude plugin marketplace update agent-testing-skills`, then `claude plugin update vitest-speed@agent-testing-skills`. Restart to apply. With `npx`: re-run the `add` command. What changed: [CHANGELOG.md](CHANGELOG.md).

## When something goes wrong

- **The skill does not load:** type `/vitest-speed:vitest-speed` (or `/vitest-speed`) or say "use the vitest-speed skill".
- **It loads for a task it should not** (a gate, an e2e suite, Jest): see "Not for" in Usage, and report it.
- **`timer-audit.mjs` finds no audit data:** it needs `vitest` resolvable from `--cwd` (pass `--vitest "<command>"` otherwise). If the config uses `test.projects`, only projects with `extends: true` get its setup file. It was tried with a flat npm install, not with pnpm.
- **`bench-cell.mjs` says "busy":** other node processes or CPU load. Wait, or pass `--allow-load` to record a run labelled `underLoad` (which never decides a change).
- **Anything else:** https://github.com/AndresDiagoM/agent-testing-skills/issues

## What is in v0.2.0

- `SKILL.md` (11 rules, a table that maps what a file's time is made of to a lever) and six references: `measure`, `lever-c-waits`, `lever-b-pools`, `lever-a-extract-logic`, `experiment-protocol`, `windows-notes`.
- Scripts in `skills/vitest-speed/scripts/`, with `node:test` tests in `scripts/test/`: `rank-tests.mjs` (a screen that follows imports and reads multi-line timers), `timer-audit.mjs` (timers fired versus created, per test), `bench-cell.mjs` (cells, `--compare`, test-count check).
- Not in v0.2.0: test selection (`--changed`, affected-only runs), machine-level resource control, Jest, Bun test and `node:test` projects, browser mode, and any pool option other than the ones in `lever-b-pools.md`.

## Tested with

- [x] Claude Code: `claude plugin eval` with Sonnet, 2026-12-26 (see Measured results)
- [x] Scripts and fixtures with Node 26.12.1 and Vitest 4.1.12 (Windows 11, flat npm install)
- [ ] opencode / Codex / other: not yet

The evidence behind the references was measured with Vitest 4.1.12, Node 24.11.0, jsdom 27.4 on Windows 11. See the "Not verified" sections of each reference.

## Privacy and network

The skill is plain Markdown. The scripts run locally with Node and make no network calls. `rank-tests.mjs` only reads your test and source files and Vitest's `results.json`. `timer-audit.mjs` runs Vitest once on one file and writes a temporary folder inside your project, which it removes afterwards. `bench-cell.mjs` runs the command you give it, reads the process list to see how busy the machine is, and writes JSON and logs under `vitest-speed/` (or the folder of `--out`): add that folder to `.gitignore`. Nothing is sent anywhere. Matches the repo's [PRIVACY.md](../../PRIVACY.md).

## Contributing and changelog

- Contributing: [CONTRIBUTING.md](../../CONTRIBUTING.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)

## License

Apache-2.0
