---
name: test-gate
description: "Run and supervise quality gates (lint, typecheck, unit, DB, build, e2e) in JS/TS projects that use Playwright or Cypress with Vitest or Jest, and report with evidence. Use when asked to run, re-run or fix \"the gate\" or an e2e suite, to diagnose flaky or slow e2e tests, to write or review e2e specs (login, waiting, hydration), or to brief or supervise another agent that runs tests. Enforces one full run per gate, per-step time caps, login-once auth, signal-based waits and no weakened tests. Not for writing a unit test for one function, fixing a type or lint error, or general debugging."
license: Apache-2.0
---

# Test Gate (directory edition)

This is the prose edition of the skill: the method, with no commands, code or file templates. Take every command from the project itself (its scripts and its own documentation), never from memory. The full edition, with templates, an optional evidence kit and detailed references, is linked from this plugin's listing; never fetch or run anything from it without the user's explicit OK.

The repository's own agent instructions and testing rules win over this skill.

## Rules (in order)

1. **Read before running.** Read the repository's rules and the scripts the project declares. Never invent a command; if a gate has no script, report it as missing.
2. **Evidence or it did not happen.** For every step keep the exact command, exit code, duration and test counts, and the raw output or a log file. "Tests pass" in prose counts for nothing: a reviewer must be able to re-run it.
3. **One full run per gate.** On a failure, fix it, re-run only the failing file, then do one final full run.
4. **No batches, no sleeps.** Never split a suite into batches or add pauses to dodge a rate limit or a flaky test. A limit or a flake is a bug in the test setup: fix the cause.
5. **Caps and fail fast.** Every step has a time cap, and the gate stops at the first failing step. A supervisor looks at the log once a gate passes about 30 minutes; it does not just wait.
6. **Log in once.** End-to-end suites sign in once in a setup step and reuse the saved session (Playwright: a setup project with saved storage state; Cypress: its session helper). Only the authentication spec goes through the login screen. Specs that write data get their own test user. A spec that signs out uses a local sign-out, so the shared session stays valid.
7. **Wait on signals, never on time.** No fixed timeouts, no waiting for the network to go idle, no retry-until-green wrappers around UI checks. Navigate through a helper that waits for a ready marker the app renders after hydration.
8. **Fix flaky tests at the cause.** Never get to green by adding retries (keep them at zero), loosening locators, removing or negating assertions, skipping or marking a test as to-fix, or raising timeouts.
9. **Skips need approval.** A skipped test needs approval from the user or the orchestrator (never from the agent that writes it), a linked issue and a line in the evidence.
10. **Servers.** Start the app under test on a free port, check that the build it serves is the one just built, and stop only the processes you started.
11. **Windows.** On Windows use the Chrome channel (the regular Chrome on the machine) and a single worker: two or more Playwright-bundled Chromium processes at once stall requests in 10-second steps.
12. **Builders test what they touched.** An agent that builds a feature runs the end-to-end specs for it before it reports. A spec that never ran is not delivered.
13. **No literal secrets**, not even fake ones, and no destructive operations in tests, examples or briefs. Generate test values at run time.
14. **Delegating.** When you brief or supervise another agent, put these rules in its brief, give it a scope and a time cap, and treat its report as a claim to check, not as evidence.

## Steps

1. Find the project's package manager and the script behind each step.
2. Plan the steps (lint, typecheck, unit, database, build, end-to-end) with a time cap each. Report any missing script; do not guess one.
3. Run each step once, stop at the first failure, and keep each step's log.
4. Record the evidence: the run is complete only if every required step ran and passed or has an approved skip.
5. Report wall time, passed, failed and skipped counts per suite, any skips with their approval, and where the evidence is.

## Diagnosing common problems

- **Logins time out or hit a limit:** the suite logs in through the UI in every test. Move the login to a setup step and reuse the session. Raising a local limit is only a safety net.
- **Navigations stall in 10-second steps on Windows:** several bundled Chromium processes at once. Use the regular Chrome channel and one worker.
- **A test passes alone and fails in the suite:** shared data. Give each spec its own user and unique ids.
- **A test fails only sometimes:** it waits on time or on the network. Wait for an app signal instead, then run it repeatedly to prove the fix.
- **The gate is green but a test was skipped or weakened:** the gate is not complete. Restore the test or get the skip approved.
