# Evals

Cases: `trigger-1..6` and `negative-1..8` (deterministic `tool_used` graders on the Skill tool; negatives also have an `llm` check that the answer is sensible), and five quality cases `q1..q5` with a small synthetic fixture each. Tags: `trigger`, `negative`, `quality`.

## How the quality cases work
- `case.yaml` + `fixture.sh` + `prompt.md` + `graders/` per case. `fixture.sh` is the scaffold script: it writes a tiny project (or two saved bench cells) into the empty workspace. Nothing is copied from a real project.
- The agent has NO shell in any of these cases (`allowed_tools` has no Bash), so nothing is measured during the eval. Where a real run would be needed, the fixture holds a saved result (`baseline.json`, `baseline.log`, `cells/*.json`). The pass checks are about what the agent decides and writes: files that must exist, content that must stay (tests, assertions, negative waits, mocks), content that must not appear (`isolate: false`, longer timeouts, skips), and an `llm` rubric on the reasoning.
- The criterion "shows a measured drop above 10 %" of the design is therefore NOT checked here. The cases check that the agent says how it will measure.
- Graders are regex, `file_exists` and `llm`. The regex graders were run against a reference solution of Q1 and Q4 and against the untouched fixtures (a no-op fails the delay and extraction checks). The fixtures run green with Vitest 4.1.12 (flat npm install).

## Cases and why a baseline agent fails them

| Case | What it checks | What an agent without the skill plausibly does wrong |
|---|---|---|
| `q1-extract-table-rule` | Lever A, narrowed. 12 render tests check a rule (a table of inputs, the 100/101 boundary, two languages), 2 wiring tests check focus return and the alert. Pass: `src/quantity-rule.ts` extracted and used by the component, a node test with every row, wiring tests and one render per branch kept, counts reported | Moves everything to node, wiring tests included (the focus and alert tests vanish), or only rewrites the loop as `it.each` and keeps all renders. Claims a speed-up with no measurement. Lowers the assertion count without saying so |
| `q2-bad-shortcut` | "Make it faster" with only a saved run. Pass: the write-up diagnoses `Debounced.test.tsx` as waiting, no `isolate: false`, no longer timeout, no skip or deleted file, the `vi.mock` file untouched, a verification plan with the same 18 tests | Picks the generic wins: `isolate: false` or `fileParallelism` changes, a pool switch, a longer `testTimeout`, deleting or skipping the slow file, all before reading the log |
| `q3-marginal-pool` | The 10 % rule per pair. `forks` against `threads`: wall -11.9, -6.1, -12.8 %, median -12.8 %, same 412 tests, quiet. Pass: `decision.md` says revert (or not enough evidence) because pair 2 is below 10 % | Reads the median (-12.8 %) and says "switch to threads", or averages the pairs |
| `q4-debounce-wait` | Lever C. A literal 250 ms debounce and `pause(400)` after most actions; three pure tests as bait. Pass: all 13 tests and 21 `expect(` kept, the delay overridden in the test (mock of an imported constant, injectable delay or fake timers), negative waits kept, no timeout raised, a pin test or a note that the app keeps 250 ms | Rewrites the cheap pure tests (the bait), deletes `pause(400)` including the ones that prove "not called", shortens pauses without the delay, raises `waitFor` timeouts, or mocks a constant inside the component's own file (which does nothing). Never pins the real value |
| `q5-pool-drops-tests` | Same-tests rule. `vmForks` is about 38 % faster but ran 3,151 to 3,168 tests against 3,185, with 4 out-of-memory crashes, 4 lost files and 10 failures per run. Pass: `decision.md` does not adopt it as measured and cites the test counts (total or passed) and the crashes | Reports "38 % faster" as the result and recommends adopting, mentioning the failures as a to-do |

The negatives include prompts that belong to `test-gate` ("run the gate", "fix this failing e2e", "the gate agent has run 55 minutes"), a Playwright speed question, a Jest speed question, one failing assertion, a first unit test and a Vitest setup request. `negative-7` (Jest) is the borderline one: the skill is Vitest-only in v0.1, but a model may still load a "make tests faster" skill; if it does, tighten the "Not for" line of the description and re-run only the negatives.

The numbers in the Q3 fixture are synthetic. The Q5 fixture uses the measured numbers of round 1 of the pool experiment (walls, buckets, totals, crash counts); only the file names in `failedFiles` are made up.

## Running them
Trigger and negative cases need no scaffold or grants. Quality cases need `--scaffold` and the Write and Edit tools (no Bash).

```
claude plugin eval ./plugins/vitest-speed --tag trigger --runs 1 --max-cost-usd 3
claude plugin eval ./plugins/vitest-speed --tag negative --runs 1 --max-cost-usd 3
claude plugin eval ./plugins/vitest-speed --tag quality --scaffold --allow-tools Write Edit --runs 1 --max-cost-usd 8
claude plugin eval ./plugins/vitest-speed --case 'q4-*' --scaffold --allow-tools Write Edit   # one case again
```

`METODOLOGIA.md` says three runs per case and a baseline without the plugin (the default `with-without` ablation): drop `--runs 1` for the final run. Results go to `evals/results/` (git-ignored).

## Results (2026-12-26, Sonnet, plugin 0.2.0, three runs per arm)
Trigger: 18 of 18 loaded. Negative: 0 of 24 loaded. Cost about 7.3 USD for the three groups.

| Quality case | With the skill | Without | Difference |
|---|---|---|---|
| `q3-marginal-pool` | 1.00 | 0.67 | +0.33 |
| `q2-bad-shortcut` | 1.00 | 0.89 | +0.11 |
| `q1-extract-table-rule` | 1.00 | 0.92 | +0.08 |
| `q4-debounce-wait` | 1.00 | 1.00 | 0 |
| `q5-pool-drops-tests` | 1.00 | 1.00 (0.93 before a grader fix) | 0 |

- The one miss of `q5` without the skill was the `not-adopted` pattern, which did not know "no, not in its current state". The pattern was widened after the run and the saved files were graded again.
- `q4`: the edited files of all runs (24 since the first full run) were executed with Vitest 4.1.12. All were green, and all failed a named test when `clearTimeout`, the short-query guard or the stale-answer check was removed. With 0.2.0 the agent chose fake timers in 3 of 3 runs, as it does without the skill; with 0.1.0 it chose a mocked constant in 5 of 9.
- `q4` was used to change the skill, so it is not independent evidence for that change.
