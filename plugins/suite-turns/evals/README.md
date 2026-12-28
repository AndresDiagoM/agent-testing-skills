# Evals

Cases: `trigger-1..4` and `negative-1..5` (deterministic `tool_used` graders on the Skill tool; the negatives also have an `llm` check that the answer is sensible), and three quality cases with a small synthetic fixture each. Tags: `trigger`, `negative`, `quality`.

The agent has no shell in any of them, so no queue runs during an eval: the quality cases check what the agent decides and writes. The queue and the hook have their own tests in `skills/suite-turns/scripts/*.test.mjs`.

| Case | What it checks |
|---|---|
| `q1-failed-under-load` | A saved run with timeouts while another suite was running. Pass: no change to tests, time limits or config, and a plan to repeat the failed file in its own turn |
| `q2-rules-for-the-agents` | Write the rules for four agents, two in PowerShell and two in WSL, with a pre-push hook that runs the tests and a limit of three workers. Pass: one queue for both systems, the gate in one turn, the push covered with `git push` still a command of its own, the worker limit untouched, and what to do when the turn does not come |
| `q3-did-not-run` | A gate log whose test step gave up waiting (exit 75). Pass: the report says "not run", neither passed nor failed, and does not use yesterday's run as proof |

## Running them

Run them with the temporary folder **outside your user folder**. Claude Code reads the `CLAUDE.md` files of the folders above the working one, so an eval under your home folder may load your personal rules in both arms.

```
# Windows: set TEMP and TMP to a folder such as D:\tmp\evals first
claude plugin eval ./plugins/suite-turns --tag trigger --runs 3 --max-cost-usd 2 --no-publish
claude plugin eval ./plugins/suite-turns --tag negative --runs 3 --max-cost-usd 2.5 --no-publish
claude plugin eval ./plugins/suite-turns --tag quality --scaffold --allow-tools Write Edit --runs 3 --max-cost-usd 5 --no-publish
```

Results go to `evals/results/` (git-ignored).

## Results (2026-12-28, Sonnet, plugin 0.1.0, three runs per arm)

Trigger: 12 of 12 loaded. Negative: 0 of 15 loaded. No run ended in an error. Cost: 4.46 USD for the three groups.

| Quality case | With the skill | Without | Difference |
|---|---|---|---|
| `q2-rules-for-the-agents` | 1.00 | 0.67 | +0.33 |
| `q1-failed-under-load` | 1.00 | 1.00 | 0 |
| `q3-did-not-run` | 1.00 | 1.00 | 0 |

How to read them:
- **The model alone already does well.** It reads a loaded run and an exit 75 correctly, and in `q2` it wrote a working lock for both systems by itself.
- **What fails without the skill in `q2`** is the push: all three runs told the agents to push through a script that takes any command (`node scripts/heavy.mjs git push`), which hides the push from permission rules and guards. That criterion is a choice of this skill. Someone who has no such guards may not mind.
- In `q3` the skill was not loaded in any of the three runs, so the case says nothing about it. It stays as a check that the plugin does no harm.
- **Changes after a first round** (1 to 3 runs): the description, because the skill also loaded for a suite that is slow on its own (`negative-2`), and the rubric of `q2`, because it asked for details that `AGENTS.md` does not need to hold. A second round was thrown away because the computer went to sleep in the middle of it.
