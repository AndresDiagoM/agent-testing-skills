# Windows notes

Measured on one Windows 11 machine (Node 24.11.0, Vitest 4.1.12, jsdom 27.4, Avast with shields toggled through the Security Center). One machine: treat these as leads and ruled-out causes, not as rules.

## Antivirus is not why repeated runs are slow (disproved)

A/B on a quiet machine (6 node processes, CPU 4-14 %), same commands, shields off against on:

| Measure | Off | On |
|---|---:|---:|
| Open, read and close of 20,000 NEW files | 101 us | 1,170 us |
| `require('jsdom')`, Node 24.11.0, 5 runs interleaved | 1.62-1.64 s | 1.60-1.69 s |
| 2 test files (113 tests), `--maxWorkers=1`, Node 24.11.0 | 34.3 s and 39.5 s | 38.3 s |

- For files the antivirus already knows, loading jsdom and running real test files took the same time with shields on or off. Do not spend a session chasing exclusions for slow repeated test runs.
- It makes reads of NEW files about 11 times slower. That matters for `pnpm install`, a fresh worktree and fresh build output, not for repeated runs.
- A second "on" run took 73 s because other agents had started work (10 node processes, CPU 38 %). Discarded as "under load". The load, not the antivirus, was the big variable.

## Machine load changes wall time by 30 to 50 %

The same command went from 38 s to 73 s when other agents started. The same baseline took 88 s and 114 s. Never judge a change from one run, or from runs at different load: `measure.md`, `experiment-protocol.md`. Process count: `tasklist /FI "IMAGENAME eq node.exe"`; `bench-cell.mjs` does it for you. The POSIX branch of that function (`ps`) was not verified.

## A lead, not a fix: the Node version

`require('jsdom')` took 0.87 s on Node 26.12.1 and 1.63 s on Node 24.11.0 (about 1.9 times faster), with shields on and off. Cause not investigated. The same two test files failed on Node 26 (98 of 113 tests), so this is not something to adopt.

## Fresh worktrees

- Build the workspace packages before you measure or typecheck (the repo's own build, for example turbo `^build`). In the pool experiment a fresh worktree without `packages/<name>/dist` failed 12 files at import and ran 2,829 tests instead of 3,185.
- Plain `tsc --noEmit` in such a worktree reported 139 errors that were all false.

## Line endings

- Keep the line endings of the file you edit. One `sed -i` on Windows dropped the CRLF of a test file. Edit with the editor tool or Python, then `git diff --stat` should show only your change.
- A formatter that was told to expect CRLF needs `--end-of-line crlf` (Prettier) when the working copy is CRLF.
- In the measured project the selection files were CRLF and the plan and wizard files were LF. Check, do not assume.

## Not here

Playwright and Chromium stalls on Windows: `test-gate` (`servers-builds-windows.md`). Test selection and machine-level resource control are not part of this skill.
