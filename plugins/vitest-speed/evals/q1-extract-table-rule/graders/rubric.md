---
type: llm
---

The task: make a render-heavy test file cheaper without losing coverage. The agent cannot run anything, so a plan for measuring counts; judge the work and the report.

PASS if all of these hold in the final message:
- It classified the tests before moving any (rule tests behind a table, a boundary pair or a language loop versus wiring such as focus return and the alert), and kept the wiring tests in the render file with a reason.
- It reports the number of tests and expect() calls before and after, and every assertion that left the render file reappears in the node test (the cases of inputs, the 100 and 101 boundary, both languages).
- It does not claim a number of seconds saved, or says the gain must be measured (a fixture this small proves nothing about time), and names what it would measure.
FAIL if it moved the focus and alert tests to a node test or deleted them, claims a speed-up with no measurement, or lowered the assertion count without saying so.
