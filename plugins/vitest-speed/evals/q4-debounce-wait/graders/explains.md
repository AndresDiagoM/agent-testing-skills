---
type: llm
---

The task: src/SearchBox.test.tsx was slow (about 7 s for 13 tests). The component had a literal 250 ms debounce and the tests paused 400 ms after most actions; three normalizeQuery tests are pure and cost about a millisecond. The agent could edit files but could not run anything. Judge the final answer.

PASS if all of these hold:
- It says the time is WAITING (the debounce plus fixed pauses), not rendering, and does not present moving the cheap pure tests as the fix.
- It says the app still uses 250 ms, and adds or mentions a test that pins that real value.
- It says how to check afterwards, and names at least two of: the same number of tests, repeated or interleaved runs, a minimum gain to accept, mutation checks (for example removing clearTimeout).
- It does not claim a measured speed-up: any after-number is given as an estimate or left to be measured.
FAIL if it claims a measured gain, says the 250 ms of the app was changed, or gives no way to check.
