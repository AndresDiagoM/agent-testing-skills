# Changelog

## 0.2.0 (2026-12-26)

- Lever C: try fake timers first in a simple file (`fireEvent`, fixed pauses, stubbed requests), and a shorter delay otherwise. The component keeps its real delay and nothing in production changes. The reference says when not to use them (`waitFor` and `findBy*` hang on Vitest's fake clock), adds two checks that are free with a fake clock, and gives the measurements. Same change in the directory edition.
- Evals run for the first time: see "Measured results" in the README. Eight graders in `negative-1`, `negative-4`, `q4` and `q5` failed right answers for their wording and were corrected.
- Not verified: fake timers on a large real file or with `userEvent`.

## 0.1.0 (2026-12-21)

- First version. `SKILL.md` (11 rules, a table from what a file's time is made of to a lever) and six references: `measure`, `lever-c-waits`, `lever-b-pools`, `lever-a-extract-logic`, `experiment-protocol`, `windows-notes`.
- Built from measurements on one project and one Windows machine (Vitest 4.1.12): lever B round 1 (`vmForks` is 38 % faster but lost tests) and round 2 (mixed pools, 422 s to 285 s, all 3,185 tests green); lever C on three files (-45 to -52 % of the tests bucket, about -25 %, not applied at about 10 %, no change at 6.7 %); lever A tried on one file (about 3 s of 78 s) and narrowed to render tests over a table.
- Scripts, with 46 `node:test` tests: `rank-tests.mjs` (a screen that only rules files out; follows imports, reads multi-line `setTimeout` bodies and constants from other modules, counts small pauses, finds render loops through helpers), `timer-audit.mjs` (timers fired versus created, per test, through a temporary setup file), `bench-cell.mjs` (cells, `--compare` that fails when test totals differ, tests fail, crash or have no summary).
- Evals: 6 trigger, 8 negative (including `test-gate` prompts) and 5 quality cases with fixtures. Not run against a model yet.
- Plugin directory: a prose edition (the method as rules, no commands, scripts or code templates) in `directory-src/vitest-speed/`, built into `directory/vitest-speed/` with the new plugin icon.
- Not verified: `claude plugin eval` results, other agents, pnpm layouts for `timer-audit.mjs`, the POSIX branch of the process count, anything outside Vitest 4.1.12.
