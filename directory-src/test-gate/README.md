# Test Gate

An agent skill that makes a coding agent run and supervise quality gates (lint, typecheck, unit, database, build, end-to-end) in JS/TS projects fast and honestly: one full run per gate, a time cap per step, login once, waits on signals, no weakened tests, and a report with evidence.

This is the **directory edition**: the method in prose, with no commands, code templates or scripts. The agent takes every command from your project. The full edition, with Playwright templates, an optional evidence kit and detailed references, is at [github.com/AndresDiagoM/agent-testing-skills](https://github.com/AndresDiagoM/agent-testing-skills/tree/main/plugins/test-gate).

## Before and after

**Before** (a real incident): an end-to-end gate took 1 h 41 min. Every test logged in through the UI and hit a limit of 30 sign-ins per 5 minutes, so the agent split the suite into batches with pauses of about 5 minutes. The tests themselves took about 30 s per batch.

**After** (what the skill makes the agent do):
- One full run per gate, with a time cap per step. No batches, no pauses.
- Log in once in a setup step and reuse the session. Only the authentication spec uses the login screen.
- Fix a flaky test at its cause. A skip needs approval from you or the orchestrator, never from the agent that writes it.
- Report the command, exit code, duration and counts of every step.

## Usage

Describe the task, or call the skill by name. It loads for requests like:

- "Run the gate and tell me what failed."
- "Why is this e2e test flaky?"
- "Review my e2e spec for login and waiting problems."
- "Write the brief for an agent that builds the reports page and runs the e2e."
- "The gate agent has been running for 55 minutes. What do you do?"

Not for: writing a unit test for one function, fixing a type or lint error, or general debugging.

## Privacy

The skill is text only. It makes no network calls and collects no data. See [PRIVACY.md](https://github.com/AndresDiagoM/agent-testing-skills/blob/main/PRIVACY.md).

## Support

Questions and bugs: [GitHub issues](https://github.com/AndresDiagoM/agent-testing-skills/issues). License: [Apache-2.0](https://github.com/AndresDiagoM/agent-testing-skills/blob/main/LICENSE).
