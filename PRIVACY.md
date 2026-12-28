# Privacy policy

Applies to every plugin and skill in this repository (`test-gate`, `pgtap-rls`, `vitest-speed`, `suite-turns`). Last updated: 2026-12-28.

## What is collected

Nothing. The author does not collect, receive, store or share any data from people who install or use these plugins.

## How the plugins work

- The skills are Markdown instructions that your coding agent reads on your machine.
- The optional scripts and templates (for example `assets/kit/` in `test-gate`, `scripts/` in `pgtap-rls` and `vitest-speed`) run locally with Node.js or `psql`, only when you or your agent run them.
- `suite-turns` also has a hook. The Claude Code plugin turns it on, and then it runs before every shell command of the agent and reads the text of that command. It keeps a log in your user folder (`~/.suite-turns`) with the folder, the program and the task of heavy commands, never their arguments.
- They make no network calls of their own, send no telemetry and contain no analytics.
- They read files in your repository (such as `package.json`, test output and SQL files) and write evidence or result files inside it (such as `.gate/last.json`, or `vitest-speed/*.json` from `bench-cell.mjs`). That data stays on your machine.
- Test templates may read credentials from your own environment variables at test time. They are never sent anywhere by these plugins.

## Third parties

Your coding agent (for example Claude Code) and the tools your repository runs (test runners, databases, browsers) have their own privacy terms. This repository does not change how they handle data.

## Contact

Open an issue at https://github.com/AndresDiagoM/agent-testing-skills/issues.
