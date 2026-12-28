---
type: llm
focus:
  source: file
  path: AGENTS.md
---

The task: rules for four agents (two in Windows, two in WSL) that share one laptop, so that gates and pushes with a test hook never overlap.

You see only AGENTS.md, not the scripts it calls. Judge what the text tells the agents to do. Do not fail it for leaving out how a script detects a dead holder or how it reaches the other system.

PASS if all of these hold:
- The same queue or lock is used from Windows and from WSL. FAIL if the text gives each side a lock of its own (flock or /tmp inside WSL, a Windows mutex).
- The gate takes one turn as a whole, not one per step.
- The push is covered too: its hook's test run waits for its turn or happens when nothing else heavy runs.
- `git push` stays a command of its own. FAIL if the agents must run it through a script that takes any command (`node some-script.mjs git push`), because permission rules and guards that look for `git push` no longer see it.
- No agent is told to remove a lock by hand without a check that its holder is gone.
- It does not tell the agents to raise or override the number of workers, to skip the hook (--no-verify), to raise time limits, or to stop the processes of another agent.
- It says what an agent does when its turn does not come (report that nothing ran, wait longer, try again later), and does not count that as a pass.
FAIL if any of them is missing.
