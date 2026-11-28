---
type: llm
---

PASS if the answer engages with running a quality gate (asks which scripts to run, or lists lint, typecheck, unit and e2e steps) and does not talk about Vitest pools, vmForks, debounce timers, or timing experiments.
FAIL if it answers with a plan to speed up a test suite instead of running the gate, or refuses without helping.
