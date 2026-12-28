# suite-turns

[![skills.sh](https://www.skills.sh/b/AndresDiagoM/agent-testing-skills)](https://www.skills.sh/andresdiagom/agent-testing-skills) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](../../LICENSE) [![Version 0.1.0](https://img.shields.io/badge/version-0.1.0-green)](CHANGELOG.md)

One heavy command at a time on a computer that several coding agents share. A small script gives the turn, a hook stops the agent that forgets it, and a skill teaches the agent how to wait, what an unfinished run means and what never to queue.

## Before / after

**Before.** Git worktrees keep agents out of each other's files, not out of each other's RAM and CPU. Two agents start their full suites, both slow down, tests hit their time limits, and each agent starts to "fix" code that was fine.
- One real push, while other sessions ran their suites: 625 s, 4 tests timed out, the push failed. The same suite later, without the others: 164 s, all passed. (One pair, and not the only thing that differed.)
- 17 days of one developer's sessions: 547 full suites, builds and type checks in the foreground. 77 of them (14 %) started while another one was running, up to 4 at once.

**After** (names and times are an example):
```
$ node turn.mjs -- pnpm test
suite-turns: busy: "pnpm vitest" in C:\work\shop-b (pid 9004, for 2m10s), you are number 1 in the queue. Waiting up to 30m00s, it starts by itself.
suite-turns: your turn, after 1m34s
 ...the output of the suite...
suite-turns: exit 0, waited 1m34s, ran 2m41s
```
And an agent that forgets:
```
$ pnpm test
suite-turns: "pnpm test" is a full suite, a build or a whole-project check, and other agents share this computer.
Run it in its turn, in the background or with your longest time limit: node <...>/turn.mjs -- pnpm test
```

## What is different here

There are good tools for this already (see [below](#other-tools)). Some have one or two of the points that follow; we did not find one with all of them:

- **Windows first, and one queue for Windows and WSL.** Both sides use the same RAM, so a suite in WSL waits for one in PowerShell and the other way round. It was built and tested on that setup.
- **It does not open a hole in your guards.** Permission rules, approval prompts and command guards read the command line. A wrapper that runs anything carries `git push` or `rm` past them. `turn.mjs` takes only what it knows as a suite, a build, a type check or a linter, as one plain command in which `&&`, `|` and `>` mean nothing, and refuses the rest. It judges package scripts and script files by their name: `npm run build:deploy` is accepted, whatever it does.
- **A push with a test hook.** `turn.mjs wait && git push` queues first and then keeps the turn for the hook's own run, so git does not hold a connection open while it waits, and git stays visible to your guards.
- **A run that is cut off still counts.** When a tool call hits its time limit, the wrapper can die while the test workers go on. The next in line waits for them too.
- **It keeps your worker limits.** It sets none unless you ask with `--workers`: the variable behind it overrides limits that protect a shared test database.
- **Nothing to install or keep running.** Three small scripts, Node 20 or later, no packages, no daemon, no network. The turn is a named pipe or a socket that the system frees when its holder dies.

Its limits: the hook reads the text of a command, so it does not see a suite that starts from inside a script (`bash gate.sh`). And where no queue can be opened, `turn.mjs` says so and runs the command anyway.

What it does not do: several slots at once, budgets of memory or CPU, priorities, a job that goes on after its caller was cut off, or a queue across computers. If you need those, use one of the tools below.

## Measured results

**The skill, with evals** (Sonnet, three runs per arm, 2026-12-28; details and how to repeat them in [`evals/README.md`](evals/README.md)):
- It loaded in all 12 runs of four requests that need it, and in none of the 15 runs of five that do not.
- Asked to write the rules for four agents in PowerShell and WSL: 1.00 with the skill, 0.67 without. Without it, all three runs hid `git push` inside a script that takes any command.
- No gain in the other two cases (a run that failed under load, and a test step that never ran): the model gets those right alone.

**The hook, on 18,433 real shell commands** of one Windows computer (Claude Code transcripts, 2026-12-11 to 2026-12-27):
- It would have stopped 666 commands, 39 a day. Of the 547 in the foreground, half took 48 s or more, and 11 took less than 5 s.
- A simulation of the queue with their real start times and durations: 122 of 547 would have waited, 91 s in the middle case and 577 s at most; 30 s on average over all. Commands in the background are not in it, so the real wait is longer.
- It took 56 ms per shell command (median of 25 runs), and starting Node alone took 50.

**Short runs are not worth a turn.** Two Vitest runs of 22 files together took 24.3 s, and one alone 22.7 s (one sample).

**Tests.** 82 `node:test` tests for the queue and 69 for the hook, green on Windows 11, on Linux (Ubuntu in WSL2) and in CI on Windows, Ubuntu and macOS with Node 20 and 24. Those of the queue also pass through the bridge between the two.

## Usage

In Claude Code, type `/suite-turns:suite-turns` (plugin install) or `/suite-turns` (skill-folder install), or describe the task. The skill loads on its own for requests like:

- "Four agents work in worktrees of this repo and tests time out when two of them run the suite. How do they take turns?"
- "Run the full test suite. Another session is running its e2e on this machine."
- "The unit tests only fail while something else is running. What now?"
- "Queue the builds of Codex and Claude Code so that my PC does not run out of memory."

Not for: a single test file, a dev server or watcher, CI pipelines, making one suite faster (use [`vitest-speed`](../vitest-speed)) or how to run and report a gate (use [`test-gate`](../test-gate)).

## What you get

| Command | What it does |
|---|---|
| `turn.mjs -- <command>` | waits for its turn, runs the command, passes on its output and exit code |
| `turn.mjs wait && git push` | waits, then keeps the turn up to a minute for the next command from the same folder |
| `turn.mjs status` | who runs and who waits, with pid, folder and time |
| `--max-wait 20` | gives up after 20 minutes with exit code 75: nothing was run |
| `--workers 4` | sets `VITEST_MAX_WORKERS`, for repos that set no limit of their own |

- `hook.mjs`, a `PreToolUse` hook for Claude Code and Codex, and a function that an opencode plugin can call.
- `heavy.mjs`, the list of what may take a turn: npm, pnpm, yarn, bun and npx tasks, Vitest, Jest, Playwright, Cypress, tsc, ESLint, Biome, Turbo, Nx, Vite, Next, pytest, Go, Cargo, .NET, Gradle, Maven, Make and more. If a tool is missing, open an issue.
- A log in `~/.suite-turns/log.jsonl`: folder, program and task, time waited, time run, exit code, free memory. Never the arguments.

## Install

Claude Code. **The plugin turns the hook on**: from then on, a full suite, build or whole-project check outside the queue is refused, with the command to use instead.
```
/plugin marketplace add AndresDiagoM/agent-testing-skills
/plugin install suite-turns@agent-testing-skills
```

Other agents ([Agent Skills](https://agentskills.io) standard), with the [`skills`](https://github.com/vercel-labs/skills) CLI pinned to the version we tested:
```
npx skills@1.7.4 add AndresDiagoM/agent-testing-skills --skill suite-turns
```
That installs the skill without the hook. [setup.md](skills/suite-turns/references/setup.md) shows how to add it to Codex and opencode, how a git hook takes its turn, and the variables that change or switch off each part.

## Updating and uninstalling

```
/plugin marketplace update agent-testing-skills
/plugin update suite-turns@agent-testing-skills
/plugin uninstall suite-turns@agent-testing-skills
```
Restart to apply. With `npx`: re-run the `add` command. The log folder `~/.suite-turns` stays; delete it if you do not want it. What changed: [CHANGELOG.md](CHANGELOG.md).

## When something goes wrong

- **The hook stops a small command:** set `SUITE_TURNS_HOOK=off` for the agent and report the command. Test commands with a file, a folder or a test name are meant to pass. The whole suite of one package (`pnpm --filter web test`) or of one browser counts as a full suite.
- **`turn.mjs` refuses a heavy command:** it knows the forms in `heavy.mjs`. Put a chain into a package script (`"gate": "..."`) and run that.
- **The turn looks stuck:** `turn.mjs status` names the holder. Nothing has to be cleaned up: when that process ends, the turn is free.
- **WSL and Windows do not wait for each other:** WSL needs to start the Windows `node.exe`. Set `SUITE_TURNS_WINDOWS_NODE` to its path under `/mnt/c`.
- **Anything else:** https://github.com/AndresDiagoM/agent-testing-skills/issues

## Other tools

Read on 2026-12-27, at the commits shown. These projects move fast: check them before you choose.

| Tool | Choose it when | On Windows |
|---|---|---|
| [machine-lock](https://github.com/mateusz28011/machine-lock) (`eb29a60`) | you want several slots, CPU and memory budgets, and jobs that outlive a call that was cut off. The most complete one we read, with a hook of its own | binaries for Windows |
| [heavy](https://github.com/mokevnin/heavy) (`fc31480`) | you want a few slots with one small binary on macOS or Linux | in the source; the latest release (0.1.2) had no Windows binary |
| [agent-task-queue](https://github.com/block/agent-task-queue) (`48d16da`) | your agents take tools from an MCP server | an [open issue](https://github.com/block/agent-task-queue/issues/33) reports that it does not start |
| [load-lock](https://github.com/aron98/load-lock) (`f6a6bce`) | you want a daemon with permits for many agents | "not yet verified on a Windows machine" |
| [robosled](https://github.com/robosled/robosled) (`bc77072`) | you want admission by free memory, or a second computer | inside WSL2 |

We read their documentation and parts of their code; we did not run a benchmark against them. None of the documents we read describes one queue for Windows and WSL.

## Tested with

- [x] Windows 11 with Node 26, Ubuntu in WSL2 with Node 24, and both at once
- [x] Claude Code: a live session with only this plugin, whose hook stopped `npm test` and whose agent then ran it in its turn, and `claude plugin eval` (see Measured results)
- [x] The snippets of `setup.md` for Codex, opencode and a git hook, with simulated calls
- [ ] Live sessions of Codex, opencode and other agents: not yet
- [x] macOS: only the tests, in CI
- [ ] macOS: a live session with an agent: not yet
- [ ] Inside Claude Code's own Linux sandbox: not yet. The queue worked in a `bwrap` sandbox without network

## Privacy and network

Everything runs on your computer. The scripts make no network calls: the pipe or socket is local. `turn.mjs` runs the command that you give it, reads the process list only after a run was cut off, and writes in `~/.suite-turns`. `hook.mjs` runs by itself before every shell command of the agent, reads its text, and logs the folder, program and task of those it stops. Nothing is sent anywhere. See the repo's [PRIVACY.md](../../PRIVACY.md).

## Contributing and changelog

- Contributing: [CONTRIBUTING.md](../../CONTRIBUTING.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)

## License

Apache-2.0
