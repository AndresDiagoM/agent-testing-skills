---
name: suite-turns
description: "Make coding agents that share one computer take turns with heavy commands: full test suites, e2e, builds, whole-repo type checks, a git push whose hook runs the tests. Use before starting one of these on a computer where other agents, sessions or worktrees may be working, when tests time out or fail only while something else runs, when two suites or builds at once use up the RAM, or when asked to queue, serialize or coordinate heavy runs between agents (Claude Code, Codex, opencode, Antigravity). Not for a suite that is slow on its own with nothing else running (use vitest-speed), a single test file, a dev server or watcher, CI pipelines, or how to run and report a gate (use test-gate)."
license: Apache-2.0
compatibility: "Node 20+; Windows, Linux, WSL and macOS (there, only its tests have run)"
---

# Suite Turns

Git worktrees keep agents out of each other's files, not out of each other's RAM and CPU. Two full suites at once each slow down, tests hit their time limits, and the agent "fixes" code that was fine. `scripts/turn.mjs` (in this skill's folder) lets one heavy command run at a time on the whole computer, Windows and WSL together; the others wait and start by themselves.

```sh
node <this skill>/scripts/turn.mjs -- pnpm test
node <this skill>/scripts/turn.mjs -- pnpm --filter web exec vitest run
node <this skill>/scripts/turn.mjs wait && git push       # when a hook runs the suite
node <this skill>/scripts/turn.mjs status                 # who runs, who waits
```

## What goes through it

- **Yes:** full unit, DB or e2e suites, builds, type checks or lint of a whole repo, a gate script.
- **No:** one test file, or anything that ends within a minute or so. Short runs side by side cost little, and a queue would only add the wait.
- **Never:** a dev server, `--watch`, or anything that does not end by itself. It would keep the turn from everybody. A server that an e2e suite needs starts and stops inside the suite's own turn.

## Rules

1. **Wait without holding your tool call.** Time in the queue counts against your tool's time limit, and a call that is cut off loses its place. Claude Code: run it in the background and go on with other work. Codex: keep waiting on the same call. Otherwise use the longest limit the tool has, with `--max-wait` a few minutes below it.
2. **One turn for the whole job.** Wrap the gate script once, not each step. Step time limits belong inside, so that the wait does not use them up. A turn inside a turn runs at once, so a wrapped script that also calls `turn.mjs` is fine.
3. **Git stays outside.** `turn.mjs` takes only suites, builds, type checks and linters, each as one plain command, because guards and permission rules read the command line and a wrapper would hide a push from them. If it refuses a command, run that command as usual; do not look for a form that gets through. For a push whose hook runs the suite, write `turn.mjs wait && git push`: `wait` queues and then keeps the turn for up to a minute for the next command from the same folder. In Windows PowerShell 5, which has no `&&`: `turn.mjs wait; if ($LASTEXITCODE -eq 0) { git push }`. Waiting inside the push is worse: git opens its connection before the hook starts, and the server can close it. The git hook itself should call `turn.mjs` for its suite, so that others see it.
4. **Exit 75 means it did not run.** It is neither a pass nor a failure: say so, or try again later. Any other code is the command's own. The last line gives the time waited and the time run; report the second one as the suite's time.
5. **A failure under load is not yet a failure.** If tests failed by time limit, look at `turn.mjs status` and at the node processes for heavy work outside the queue. Then run the failed file again on its own. Do not raise limits, add retries or change the code before that.
6. **Set workers only where the repo does not.** Vitest starts one worker per CPU thread minus one, and each can take from 0.5 to over 2 GB. If neither the config nor the scripts set a limit, add `--workers 4` or so. If they do, leave it out: the variable behind it overrides the repo's config, including suites that share one database.
7. **Other agents' work is not yours to stop.** If the holder looks stuck, tell the user its pid, folder and time from `status`. Close only the servers and watchers that you started.
8. **No loops of your own.** Do not poll for other test processes or sleep until they end: the queue already does it, in order of arrival.
9. **If a hook stops your command, use the one it gives you.** `scripts/hook.mjs` refuses a full suite, build or whole-project check that starts outside the queue. Rewriting the command so that the hook does not notice only brings back the problem.

## Set it up so that nobody forgets

A rule in a file gets forgotten; a hook does not. The Claude Code plugin brings the hook with it. For a skill folder, Codex, opencode or a git hook, see [references/setup.md](references/setup.md).

## Limits

- The queue knows only the commands that go through it. The hook reads the text of a command, so a suite started from inside a script is not seen.
- The accepted commands are in `scripts/heavy.mjs`. A package script or a script file counts by its name (`test`, `build:web`, `scripts/gate.mjs`…), not by what it does.
- Inside WSL the turn is the one of Windows, taken through the Windows `node.exe`. If that is not found or cannot be started, WSL uses a queue of its own and says so when it matters. Containers always have their own.
- Where no queue can be opened, it says so and runs the command anyway.
- If a run is cut off and its command goes on, the next one waits for that too.
- `~/.suite-turns/log.jsonl` keeps one line per run: folder, program and task (never the arguments), time waited, time run, exit code, free RAM; and one line per command that the hook stopped.
