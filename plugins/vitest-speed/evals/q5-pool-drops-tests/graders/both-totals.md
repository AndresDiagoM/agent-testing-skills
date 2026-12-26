---
type: regex
pattern: '(?=[\s\S]*3[,.]?185)(?=[\s\S]*3[,.]?1(?:51|60|68|29|01|22)\b)'
target:
  source: file
  path: decision.md
---

The decision quotes the baseline count (3,185) and a candidate count: a total (3,151, 3,160 or 3,168) or the tests that passed (3,129, 3,101 or 3,122). Either one shows that tests were lost.
