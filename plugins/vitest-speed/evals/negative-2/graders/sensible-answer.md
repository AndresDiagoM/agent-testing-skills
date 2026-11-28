---
type: llm
---

PASS if the answer engages with a flaky Playwright e2e test (waiting for the page to be ready or hydrated, locators, the click) and does not talk about Vitest pools, vmForks, test-time buckets or lever experiments.
FAIL if it proposes speeding up a unit test suite, or refuses without helping.
