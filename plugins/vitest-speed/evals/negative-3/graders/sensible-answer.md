---
type: llm
---

PASS if the answer is about Playwright e2e speed (login once with storageState, workers, sharding, waits, what to run when) and does not apply Vitest-specific advice such as vmForks pools, vmMemoryLimit or the Vitest Duration buckets.
FAIL if it answers with Vitest pool experiments, or refuses without helping.
