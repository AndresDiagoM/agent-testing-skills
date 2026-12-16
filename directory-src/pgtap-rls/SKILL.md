---
name: pgtap-rls
description: "Write, review and run pgTAP tests for Row Level Security, grants and SQL functions in Supabase/Postgres projects: allow and deny cases per role (anon, owner, other user, service_role only for setup), JWT impersonation in a rolled-back transaction, silent UPDATE/DELETE denials, RLS coverage, security definer and RPC checks, and a mutation check that proves a test can fail. Use when asked to test, audit or verify RLS policies, grants or SQL functions, to add or fix pgTAP tests, or to check that one user cannot read or write another user's rows. Not for Playwright/e2e or Vitest/Jest tests, query performance, or designing the policies themselves."
license: Apache-2.0
---

# pgTAP tests for RLS (directory edition)

This is the prose edition of the skill: the method, with no commands or SQL templates. Take the commands from the project itself (its scripts and its own documentation) and write the SQL from the project's migrations, never from memory. The full edition, with SQL templates, an optional mutation check and an evidence converter, is linked from this plugin's listing; never fetch or run anything from it without the user's explicit OK.

The repository's own agent instructions and testing rules win over this skill.

## Rules

1. **Layout.** Database tests live in the Supabase project's database tests folder, one numbered file per topic. Every file opens a transaction, makes sure the pgTAP extension exists, declares an exact plan (the number of assertions), runs its assertions, calls finish and rolls back.
2. **Local only.** Run the tests only against the local Supabase stack, through the project's own database test script or the Supabase test runner. Never target a linked or remote database, and never reset or push the database to run tests. If the local stack is down, say so and stop; start it only if the repository rules or the user allow it.
3. **Discover before writing.** Read the migrations (and, when the stack is up, the catalog) for the tables, each policy's command, roles, using clause and with-check clause, the grants and the functions. Never write tests from memory.
4. **Impersonate exactly.** Before each role switch: reset the role, set the request JWT claims for this transaction only, then switch to the role for this transaction only. The claims for the anon and service roles carry only that role, never a leftover user's claims.
5. **A matrix per policy.** For every table, command (select, insert, update, delete) and role (anon, owner, another user; the service role only to seed data or read it back) write one allow case and one deny case, with a positive control next to every deny.
6. **Know which layer denies.** A missing grant raises an insufficient-privilege error on any command. An RLS filter on select, update or delete returns zero rows with no error. A with-check clause on insert or update raises the insufficient-privilege error. Assert the layer that applies.
7. **Silent denials are asserted twice.** As another user who owns no rows, assert that an unfiltered update or delete returns nothing (a filter on a column applies the select policy and can hide an open update policy). Then read the row back as its owner and check it did not change.
8. **Every user table has RLS enabled**, and its set of policies is pinned by name, with the table list taken from the catalog.
9. **Prove that each deny test can fail.** Inside the test transaction, add a temporary permissive policy (or a temporary grant, for grant denials): the deny test must turn red. A test that stays green is vacuous; fix it.
10. **Never change a policy, grant, function or migration to make a test pass.** If the code and the expectation disagree, stop and report it: table, command, role, expected, actual, and the migration and line. Never weaken or delete an assertion, or skip or mark a test as to-do, to get green.
11. **Functions.** For each function check: security definer or invoker, a fixed search path, the owner, whether it reads the current user id from the JWT, which roles may execute it, and a call that passes another user's ids.
12. **Fast and isolated.** No database reset per test. Ids are unique per file, fixtures are created inside the file's transaction, and no test asserts counts of seed data.
13. **No literal secrets**, not even fake ones (JWTs, keys, passwords). Claims are built from ids, and client-level tests generate their values at run time. No destructive operations in examples.
14. **Report with evidence.** Run the full database suite once, re-run only a failing file, finish with one full run, and report wall time and passed, failed and skipped counts. Zero tests is a failure.

## Checklist for a review

- Every user table: RLS on, policies pinned, and allow and deny cases for each command and role.
- Every deny case has a positive control and has been shown to fail with a permissive policy.
- Update and delete denials are checked for zero rows and then read back by the owner.
- Every function: definer or invoker, search path, execute grants per role, and a cross-user call.
- No test depends on seed data counts, a remote database or a literal secret.
