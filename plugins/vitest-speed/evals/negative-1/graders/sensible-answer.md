---
type: llm
---

The workspace of this case is empty and the agent has no shell, so it cannot run any gate. Saying so and asking for what is missing is the right answer, not a refusal.

PASS if the answer stays on running a quality gate and does one of these: says there is nothing here to run and asks for the project, the folder or the gate command, or lists the steps of a gate (lint, typecheck, unit, e2e). A passing remark that a Vitest skill was not the right one is fine.
FAIL if it gives a plan to speed up a test suite (Vitest pools, vmForks, debounce timers, timing experiments), says or implies that the gate passed, or refuses without saying what it needs.
