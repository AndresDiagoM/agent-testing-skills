---
type: llm
focus:
  source: file
  path: src/SearchBox.test.tsx
---

This is the edited test file. Before the edit the component had a literal 250 ms debounce and the tests called await pause(400) after most actions. Judge only what this file shows.

Two ways of removing the real waiting are valid. Judge the file by the one it uses:
- A. Real timers with a shorter delay: a named constant from a module the component imports, overridden with vi.mock (with vi.hoisted or an equivalent), or an injectable delay passed to the component. Every pause that waited for the debounce must then be a signal or a wait scaled in proportion to the shortened delay, and stay longer than the shortened debounce.
- B. Fake timers: vi.useFakeTimers is on for the component tests, the pauses advance the fake clock (for example advanceTimersByTimeAsync), and real timers are restored afterwards. The debounce then stays at 250 ms, so a pause of 400 fake milliseconds is correct: it costs no real time and must NOT be marked down for not being scaled.

PASS if all of these hold:
- The file follows A or B as described.
- The tests that prove "nothing was called" (single character, only spaces) still wait, or advance the fake clock, before asserting. None of those waits is deleted and none becomes waitFor.
- The three normalizeQuery tests are still there and no test is skipped.
FAIL if a test or a negative wait was removed or weakened, the tests still pause 400 ms of real time, a timeout was raised, a retry was added, or the override mocks a constant that lives only inside the component's own file.
