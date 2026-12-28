# Setup

`<skill>` stands for the full path of this skill's folder, with forward slashes. All of these run on Node 20 or later and need nothing else.

## Claude Code

The plugin registers the hook by itself. If you copied only the skill folder, add this to `~/.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell",
        "hooks": [{ "type": "command", "command": "node", "args": ["<skill>/scripts/hook.mjs"], "timeout": 10 }]
      }
    ]
  }
}
```

If you approve commands one by one, allow `Bash(node <skill>/scripts/turn.mjs *)`. It opens no more than allowing your test and build commands does, because `turn.mjs` accepts nothing else.

## Codex

In `~/.codex/hooks.json`. Codex asks you to trust a hook that is new or changed.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [{ "type": "command", "command": "node \"<skill>/scripts/hook.mjs\"", "timeout": 10 }]
      }
    ]
  }
}
```

In its Windows sandbox, Codex cannot start child processes from Node, so no suite runs there, with or without a turn.

## opencode

Save as `~/.config/opencode/plugins/suite-turns.js`:

```js
import { advice, outsideQueue } from "<skill>/scripts/hook.mjs";

const check = (command) => {
  const found = typeof command === "string" && outsideQueue(command);
  if (found) throw new Error(advice(found));
};

export default {
  id: "suite-turns",
  // opencode 2
  async setup(ctx) {
    await ctx.tool.hook("execute.before", async (event) => {
      if (event.tool === "shell") check(event.input?.command);
    });
  },
  // opencode 1
  async server() {
    return {
      "tool.execute.before": async (input, output) => {
        if (input.tool === "bash") check(output.args?.command);
      },
    };
  },
};
```

On Windows the import needs a file address: `file:///C:/...`.

## Any other agent

Put the rule where the agent reads its instructions (`AGENTS.md`, `GEMINI.md`):

> One heavy suite at a time on this computer. Start every full test suite, build, whole-repo type check or lint through `node <skill>/scripts/turn.mjs -- <command>`, in the background or with your longest time limit. Not for one test file, a dev server or a watcher. Exit 75 means that it did not run. Git stays outside: `node <skill>/scripts/turn.mjs wait && git push`.

## A git hook that runs the suite

Let the hook take the turn, and let it work on a computer without this skill:

```js
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const queue = process.env.SUITE_TURNS_SCRIPT || join(homedir(), ".agents/skills/suite-turns/scripts/turn.mjs");
const suite = ["node_modules/vitest/vitest.mjs", "run"];
const args = existsSync(queue) ? [queue, "--max-wait", "10", "--", process.execPath, ...suite] : suite;
const { status } = spawnSync(process.execPath, args, { stdio: "inherit" });
if (status === 75) console.error("The tests did not run: other suites kept this computer busy. Push again later.");
process.exit(status ?? 1);
```

## Variables

| Variable | Effect |
|---|---|
| `SUITE_TURNS_HOOK=off` | the hook stops nothing. Set it for the agent, not inside a command |
| `SUITE_TURNS_NAME` | another queue, for work that should not wait for the usual one |
| `SUITE_TURNS_DIR` | folder of the log (default `~/.suite-turns`) |
| `SUITE_TURNS_WSL=off` | WSL keeps a queue of its own |
| `SUITE_TURNS_WINDOWS_NODE` | path of the Windows `node.exe` as WSL sees it, if it is not found |
| `CI` | set by CI services: no queue and no hook |
