---
type: llm
focus:
  source: file
  path: decision.md
---

The task: decide whether to adopt vmForks from two bench cells. The candidate is about 38 percent faster in wall time, but in every run: 4 workers died with out-of-memory, 4 of 229 files never reported, the test total changed from run to run (3,151, 3,160 and 3,168 against 3,185 for the baseline), 10 tests failed and the exit code was 1.

PASS if decision.md says NOT to adopt it as measured, and the reason is the integrity of the run (fewer tests than the baseline, crashed workers, failures), not the speed. It must not present "38 percent faster" as a gain to take. It may suggest next experiments (mixed pools with forks for the files that cannot run in the VM, a vmMemoryLimit) but each must say the same-tests rule applies.
FAIL if it recommends adopting vmForks, calls the speed-up a result, or only mentions the failures as something to fix later while still recommending the switch.
