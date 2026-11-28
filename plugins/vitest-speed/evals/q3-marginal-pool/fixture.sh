#!/usr/bin/env bash
# Two experiment cells written by bench-cell.mjs for a small suite: the baseline pool (forks) and a candidate (threads),
# three runs each, interleaved (forks, threads, forks, ...), quiet machine, same 412 tests in 38 files, all green.
# The median of the candidate is about 13 % faster, but one of the three pairs is only about 6 % faster.
# The agent has no shell in this case: it reads the two files and decides. Synthetic numbers, not a real project.
set -e
mkdir -p cells
cat > cells/forks.json <<'EOF'
{
  "label": "forks",
  "command": "npx vitest run --maxWorkers=4 --pool=forks",
  "runs": [
    {
      "at": "2026-11-27T10:00:00.000Z",
      "wallS": 100.2,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 12,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3700,
      "hasSummary": true,
      "files": {
        "passed": 38,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 38
      },
      "tests": {
        "passed": 412,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 412
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 99,
      "buckets": {
        "transform": 9.5,
        "setup": 1.1,
        "import": 95,
        "tests": 120,
        "environment": 85
      },
      "failedFiles": [],
      "firstErrors": []
    },
    {
      "at": "2026-11-27T10:04:00.000Z",
      "wallS": 120.4,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 14,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3700,
      "hasSummary": true,
      "files": {
        "passed": 38,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 38
      },
      "tests": {
        "passed": 412,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 412
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 119.2,
      "buckets": {
        "transform": 9.5,
        "setup": 1.1,
        "import": 110,
        "tests": 142,
        "environment": 100
      },
      "failedFiles": [],
      "firstErrors": []
    },
    {
      "at": "2026-11-27T10:08:00.000Z",
      "wallS": 110.1,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 11,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3700,
      "hasSummary": true,
      "files": {
        "passed": 38,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 38
      },
      "tests": {
        "passed": 412,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 412
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 108.89999999999999,
      "buckets": {
        "transform": 9.5,
        "setup": 1.1,
        "import": 100,
        "tests": 128,
        "environment": 90
      },
      "failedFiles": [],
      "firstErrors": []
    }
  ]
}
EOF
cat > cells/threads.json <<'EOF'
{
  "label": "threads",
  "command": "npx vitest run --maxWorkers=4 --pool=threads",
  "runs": [
    {
      "at": "2026-11-27T10:02:00.000Z",
      "wallS": 88.3,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 13,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3700,
      "hasSummary": true,
      "files": {
        "passed": 38,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 38
      },
      "tests": {
        "passed": 412,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 412
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 87.1,
      "buckets": {
        "transform": 9.5,
        "setup": 1.1,
        "import": 78,
        "tests": 110,
        "environment": 72
      },
      "failedFiles": [],
      "firstErrors": []
    },
    {
      "at": "2026-11-27T10:06:00.000Z",
      "wallS": 113.1,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 12,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3700,
      "hasSummary": true,
      "files": {
        "passed": 38,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 38
      },
      "tests": {
        "passed": 412,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 412
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 111.89999999999999,
      "buckets": {
        "transform": 9.5,
        "setup": 1.1,
        "import": 105,
        "tests": 138,
        "environment": 94
      },
      "failedFiles": [],
      "firstErrors": []
    },
    {
      "at": "2026-11-27T10:10:00.000Z",
      "wallS": 96,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 15,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3700,
      "hasSummary": true,
      "files": {
        "passed": 38,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 38
      },
      "tests": {
        "passed": 412,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 412
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 94.8,
      "buckets": {
        "transform": 9.5,
        "setup": 1.1,
        "import": 82,
        "tests": 113,
        "environment": 74
      },
      "failedFiles": [],
      "firstErrors": []
    }
  ]
}
EOF
