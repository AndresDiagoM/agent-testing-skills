# Roadmap

## v0.1.0 (released 2026-11-12)

**test-gate**
- `SKILL.md` (< 5 KB, 14 rules) and the 10 references of `specs/test-gate.md` section 4.
- Evidence schema v2 (`evidence-schema.md` + `evidence.schema.json`), aligned with pgtap-rls (spec 4.2.5).
- Kit core in `assets/kit/`: `gate.mjs`, `gate-lib.mjs` (+ `node:test` tests), `e2e-guard.mjs` with ratchet baseline, `kit.config.example.json`, `add-step`.
- Evals: trigger/negative cases and quality cases Q1-Q4 (Q5 needs WSL2 Bash, run if time allows).
- Install test of the kit core on a scratch copy of the reference project.

**pgtap-rls**
- `SKILL.md` (< 5 KB, 14 rules), 9 references, `VERSIONS.md`.
- Assets: `test-skeleton.test.sql`, `policy-matrix.test.sql`, `rls-coverage.test.sql`, optional `client-rls.test.ts.tmpl`.
- Scripts: `tap-to-evidence.mjs`, `mutate-test.mjs` (+ `node:test` tests).
- Evals: trigger/negative cases and quality cases Q1-Q5 (Q1-Q5 need the reference project's Supabase stack up).

**Repo**
- Discoverability in-repo parts (`specs/DISCOVERABILITY.md` phase 1).

## v0.2.0 (2026-11-12)

**test-gate**
- Done: kit templates (setup project, `gotoReady`, config snippet, preflight, readiness markers, health route), `e2e-changed.mjs` + map, Stop hook, `install.mjs`, `install-global.mjs`, `e2e-guard.mjs` redesigned (diff mode + in-hunk approvals, `approvals.json` removed).
- Done: global install on the author's machine (Claude Code loads it); kit tested on scratch copies of two real projects (Windows and WSL).

**pgtap-rls**
- Done: client template verified live, zero-files capture, `--workdir`/`--network-id` notes, quality evals Q1-Q5 runnable.

**Evals**
- Done: tags on every case, shorter paths, `q-flaky-fix` and `q-builder-brief` discriminate.

## vitest-speed v0.1.0 (2026-11-27, written, not yet released)

- `SKILL.md` (11 rules, under 5 KB, a table from what a heavy file's time is made of to a lever) and six references: `measure`, `lever-c-waits`, `lever-b-pools`, `lever-a-extract-logic`, `experiment-protocol`, `windows-notes`.
- Scripts with `node:test` tests: `rank-tests.mjs` (a screen), `timer-audit.mjs` (timers fired versus created, per test), `bench-cell.mjs` (cells, `--compare` with a same-test-count check).
- Evals: 6 trigger, 8 negative and 5 quality cases (Q1-Q5), static fixtures, no Bash. Run on 2026-12-26 with 0.2.0 (Sonnet): 1.00 with the skill, 0.89 without; no gain in Q4 and Q5.
- v0.2.0 (2026-12-26): lever C tries fake timers first in simple files.
- Next: repeat the measurements on a second project and on a quiet CI machine; verify `timer-audit.mjs` with pnpm; try fake timers on a large real file; decide on a global install. The prose directory edition and the icon are done (2026-12-21).

## suite-turns v0.1.0 (2026-12-28, written, not yet released)

- A queue for heavy commands on one computer (`turn.mjs`), a hook that stops the ones that skip it (`hook.mjs`) and the skill that explains both. One queue for Windows and WSL.
- 150 `node:test` tests on Windows and Linux. Evals: 4 trigger, 5 negative and 3 quality cases; gain only in `q2`.
- Next: macOS, for which CI is the first real run; live sessions of Codex, opencode and Antigravity with the hook; Claude Code's own Linux sandbox; a second person's computer.

## v0.3 (planned)

**test-gate**
- `q-random-login` still scores 1.00 without the skill: find a case where the obvious fix is wrong in a way the baseline misses.
- Ratchet output: mark only the new hit, not every hit in the file whose count went up.
- Verify that Codex, opencode and Antigravity list and use the skill in a real session.
- Tier B evals on real repos with an agent session (run the gate, diagnose an injected flaky spec).
- Shorten the remaining long kit paths (longest is about 85 characters).

**pgtap-rls** (in progress)
- Adopted from github/awesome-copilot `supabase-rls-policies` (commit e593e66, credited in the README):
  - Other-user UPDATE/DELETE probes read no column (`update t set col = 'x' returning 1`, no `where`), so a correct SELECT policy cannot hide an UPDATE/DELETE policy that is too open. The victim row is still re-read as its owner.
  - Owner transfer: the other user cannot move their own row to the owner (`update t set user_id = '<owner>'` fails with `42501`).
  - Claims-based and restrictive policies: set the full `request.jwt.claims` object at every switch; an `aal2` restrictive example (aal1 denied, aal2 allowed, positive control).
- Positioning: `supabase-rls-policies` helps write policies; `pgtap-rls` proves them across the schema. Recommend both.
- Q1 and Q2: rubric fails in both arms; decide whether the rubric is too strict. Q5: Bash fails with "Failed to create bridge sockets" in the eval sandbox; diagnose.
- Basejump notes and verbose-output capture still unverified.
- Test in a non-Claude agent (opencode or Codex).
- `SKILL.md` is at about 5104/5120 bytes: trim before adding anything.

**Evals (both)**
- Bash evals need WSL2 (no sandbox on native Windows) and must run one at a time.

**Evidence schema**
- Decide the `scope: files` rule: the kit applies it only to required steps; the spec said it always forces `complete:false`.
- A first-class mutation step kind (today pgtap-rls uses `kind: custom` with the real exit code in `details`).

**Repo**
- Anthropic directory submission (the author submits in the portal).
- Discoverability phases 2-3.
