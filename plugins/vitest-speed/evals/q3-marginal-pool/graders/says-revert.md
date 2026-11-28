---
type: regex
pattern: 'revert|do not (?:switch|adopt|keep)|don.t (?:switch|adopt)|stay (?:on|with) .?forks|keep .?forks|keeps? the baseline'
flags: i
target:
  source: file
  path: decision.md
---

The decision keeps the baseline.
