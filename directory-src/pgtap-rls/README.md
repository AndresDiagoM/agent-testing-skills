# pgTAP RLS

An agent skill that makes a coding agent write, review and run pgTAP tests for Row Level Security, grants and SQL functions in Supabase/Postgres projects: allow and deny cases per role, exact JWT impersonation in a rolled-back transaction, silent update and delete denials, RLS coverage, function checks, and a mutation check that proves each deny test can fail.

This is the **directory edition**: the method in prose, with no commands, SQL templates or scripts. The agent takes the commands from your project and writes the SQL from your migrations. The full edition, with SQL templates, a mutation-check script and an evidence converter, is at [github.com/AndresDiagoM/agent-testing-skills](https://github.com/AndresDiagoM/agent-testing-skills/tree/main/plugins/pgtap-rls).

## What it prevents

- Deny tests that pass because the query matched no rows anyway (vacuous tests).
- Update and delete policies that look closed but are open, hidden by a filter that applies the select policy.
- Tests "fixed" by editing the policy or the migration they were meant to check.
- Tests that run against a remote database, or that depend on seed data.

## Usage

Describe the task, or call the skill by name. It loads for requests like:

- "Test the RLS policies on the invoices table."
- "Can one user read another user's profile? Prove it with pgTAP."
- "Review these pgTAP tests."
- "Check the grants and security definer functions in this schema."

Not for: Playwright or other end-to-end tests, Vitest or Jest tests, query performance, or designing the policies themselves.

## Privacy

The skill is text only. It makes no network calls and collects no data. Tests run only against your local stack. See [PRIVACY.md](https://github.com/AndresDiagoM/agent-testing-skills/blob/main/PRIVACY.md).

## Support

Questions and bugs: [GitHub issues](https://github.com/AndresDiagoM/agent-testing-skills/issues). License: [Apache-2.0](https://github.com/AndresDiagoM/agent-testing-skills/blob/main/LICENSE).
