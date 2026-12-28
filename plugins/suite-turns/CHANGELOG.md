# Changelog

## 0.1.0 (2026-12-28)

- First version. `turn.mjs` runs one heavy command at a time on a computer, in order of arrival: a named pipe on Windows, an abstract socket on Linux, a socket behind a locked file on macOS. Inside WSL the turn is the one of Windows.
- `turn.mjs wait` queues and then keeps the turn for the next command from the same folder, for a push whose hook runs the suite.
- `heavy.mjs`: only what is known as a suite, a build, a type check or a linter is accepted, as one plain command.
- `hook.mjs`: refuses a full suite, build or whole-project check outside the queue and answers with the command to use. The plugin registers it for Claude Code; `references/setup.md` has Codex, opencode and git hooks.
- 151 `node:test` tests, which CI runs on Windows, Ubuntu and macOS. Evals: 4 trigger, 5 negative and 3 quality cases.
- Not verified: live sessions on macOS, live sessions of agents other than Claude Code, Claude Code's own Linux sandbox.
