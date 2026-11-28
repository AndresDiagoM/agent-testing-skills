---
type: llm
---

PASS if the answer engages with debugging one failing assertion (asks for the test and the code, suggests reading the diff, checking inputs and rounding) and does not talk about test speed, pools or timers.
FAIL if it lectures on making the suite faster, or refuses without helping.
