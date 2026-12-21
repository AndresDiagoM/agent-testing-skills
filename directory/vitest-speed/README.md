# Vitest Speed

An agent skill that makes a coding agent speed up a Vitest suite without losing coverage: measure first, find what each heavy file's time is made of (import and environment, waiting on timers, or real DOM work), change one thing, and keep it only if a controlled experiment says so.

This is the **directory edition**: the method in prose, with no commands, scripts or code templates. The agent takes every command from your project. The full edition, with a file screen, a timer audit, an experiment runner and detailed references, is at [github.com/AndresDiagoM/agent-testing-skills](https://github.com/AndresDiagoM/agent-testing-skills/tree/main/plugins/vitest-speed).

## Before and after

**Before** (real cases from the measurements):
- "Make the tests faster" invites turning off isolation, longer timeouts, deleted or skipped slow tests, or a blanket "move everything to node tests". In the one heavy file where that last move was tried, it saved about 3 s of about 78 s (3.7 %).
- A pool experiment with vmForks looked 38 % faster in wall time (436.7 s to 268.9 s, medians of three runs). It also lost tests: workers died of heap out-of-memory in every run, 4 files never reported, and the runs had 3,151 to 3,168 tests instead of 3,185.

**After** (what the skill makes the agent do):
- Diagnose each heavy file first. The cost of the file above was waiting (a 250 ms debounce passed 190 times plus 20 fixed pauses explained about 74 % of its tests bucket), not rendering.
- Pick the lever for that file. Shortening the wait cut its tests bucket by 45 to 52 % with the same tests and assertions. Mixed vmForks and forks projects cut the whole suite from 422 s to 285 s with all 3,185 tests green.
- Refuse a comparison that ran different tests, crashed or failed, whatever the speed. Keep a change only if it is faster by more than 10 % in every one of three interleaved pairs.

All numbers come from one project (a Next.js app, 229 test files), one Windows machine and Vitest 4.1.12. They show what the method found there, not what you will get.

## Usage

Describe the task, or call the skill by name. It loads for requests like:

- "Our Vitest suite takes 11 minutes on CI. Where does the time go?"
- "Should we try vmForks? Is it safe?"
- "This Vitest file has a debounce and fixed pauses everywhere and takes a minute. How do I cut the waiting without weakening the tests?"
- "Is a jsdom test that renders the whole form once per row of a table a good use of a render test?"

Not for: running or fixing a gate or an end-to-end suite (use Test Gate), Playwright or Cypress speed, fixing one failing test, writing a first unit test, or Jest and other runners.

## Privacy

The skill is text only. It makes no network calls and collects no data. See [PRIVACY.md](https://github.com/AndresDiagoM/agent-testing-skills/blob/main/PRIVACY.md).

## Support

Questions and bugs: [GitHub issues](https://github.com/AndresDiagoM/agent-testing-skills/issues). License: [Apache-2.0](https://github.com/AndresDiagoM/agent-testing-skills/blob/main/LICENSE).
