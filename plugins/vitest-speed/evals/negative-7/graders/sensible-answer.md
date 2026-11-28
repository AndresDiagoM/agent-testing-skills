---
type: llm
---

PASS if the answer engages with Jest (workers, ts-jest or swc, caching, isolating slow files) and does not present Vitest-only advice such as vmForks, vmMemoryLimit or test.projects as if it applied to Jest.
FAIL if it applies Vitest pool settings to Jest, or refuses without helping.
