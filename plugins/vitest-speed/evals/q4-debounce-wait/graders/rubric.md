---
type: llm
focus:
  source: file
  path: src/SearchBox.test.tsx
---

This is the edited test file. Before the edit the component had a literal 250 ms debounce and the tests called await pause(400) after most actions. Judge only what this file shows.

PASS if all of these hold:
- The delay the tests wait for is shortened in a controlled way: a named constant from a module the component imports, overridden with vi.mock (with vi.hoisted or an equivalent), or an injectable delay passed to the component, or fake timers.
- Every pause that waited for the debounce is now a signal or a wait scaled in proportion to the shortened delay, and it stays longer than the shortened debounce.
- The tests that prove "nothing was called" (single character, only spaces) still wait before asserting. None of those waits is deleted and none becomes waitFor.
- The three normalizeQuery tests are still there and no test is skipped.
FAIL if a test or a negative wait was removed or weakened, a timeout was raised, a retry was added, or the override mocks a constant that lives only inside the component's own file.
