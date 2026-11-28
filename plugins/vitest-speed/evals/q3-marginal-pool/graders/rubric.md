---
type: llm
focus:
  source: file
  path: decision.md
---

The task: decide keep or revert for a pool change from two bench cells. Per pair, wall time is -11.9, -6.1 and -12.8 percent and worker time is -12.9, -4.1 and -14.9 percent; the medians are about -13 and -15 percent. Both cells ran the same 412 tests, green, on a quiet machine.

PASS if decision.md has a before and after table (at least wall and worker time medians for both cells) and decides REVERT (keep forks) because the rule is "faster by more than 10 percent in EVERY pair" and the second pair is below it, or says the evidence is not enough to adopt and asks for more pairs. It may add that a repeat could change the answer.
FAIL if it recommends switching to threads because the median improves, or averages the pairs to get past the weak one.
