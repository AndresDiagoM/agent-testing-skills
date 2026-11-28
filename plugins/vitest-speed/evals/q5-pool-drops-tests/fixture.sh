#!/usr/bin/env bash
# Two experiment cells written by bench-cell.mjs for a pool experiment on a suite of 229 files and 3,185 tests, 4 workers:
# the baseline (forks) and a candidate (vmForks). The candidate is about 38 % faster on wall time, but in every run 4 workers
# died with "JavaScript heap out of memory", 4 files never reported and the test total changes from run to run.
# The numbers are the measured ones of the first round of the evidence; the file names in failedFiles are made up.
# The agent has no shell in this case: it reads the two files and decides.
set -e
mkdir -p cells
cat > cells/forks.json <<'EOF'
{
  "label": "forks",
  "command": "node node_modules/vitest/vitest.mjs run --maxWorkers=4 --pool=forks",
  "runs": [
    {
      "at": "2026-11-27T14:10:00.000Z",
      "wallS": 663.684,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 75,
      "underLoad": true,
      "peakNodeMemMbAllProcesses": 6629,
      "hasSummary": true,
      "files": {
        "passed": 229,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 229
      },
      "tests": {
        "passed": 3185,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 3185
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 661.66,
      "buckets": {
        "transform": 26.82,
        "setup": 2.07,
        "import": 953.07,
        "tests": 943.03,
        "environment": 622.86
      },
      "failedFiles": [],
      "firstErrors": []
    },
    {
      "at": "2026-11-27T14:31:00.000Z",
      "wallS": 436.711,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 13,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3709,
      "hasSummary": true,
      "files": {
        "passed": 229,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 229
      },
      "tests": {
        "passed": 3185,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 3185
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 434.78,
      "buckets": {
        "transform": 16.04,
        "setup": 1.27,
        "import": 555.29,
        "tests": 718.64,
        "environment": 360.52
      },
      "failedFiles": [],
      "firstErrors": []
    },
    {
      "at": "2026-11-27T14:49:00.000Z",
      "wallS": 432.816,
      "exitCode": 0,
      "nodeBefore": 9,
      "cpuBeforePct": 23,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 3655,
      "hasSummary": true,
      "files": {
        "passed": 229,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 229
      },
      "tests": {
        "passed": 3185,
        "failed": 0,
        "skipped": 0,
        "todo": 0,
        "total": 3185
      },
      "errors": 0,
      "crashes": {
        "oom": 0,
        "workerExit": 0
      },
      "durationS": 431.43,
      "buckets": {
        "transform": 16.04,
        "setup": 1.18,
        "import": 554.66,
        "tests": 716.38,
        "environment": 354.96
      },
      "failedFiles": [],
      "firstErrors": []
    }
  ]
}
EOF
cat > cells/vmForks.json <<'EOF'
{
  "label": "vmForks",
  "command": "node node_modules/vitest/vitest.mjs run --maxWorkers=4 --pool=vmForks",
  "runs": [
    {
      "at": "2026-11-27T14:20:00.000Z",
      "wallS": 314.447,
      "exitCode": 1,
      "nodeBefore": 9,
      "cpuBeforePct": 43,
      "underLoad": true,
      "peakNodeMemMbAllProcesses": 16628,
      "hasSummary": true,
      "files": {
        "passed": 220,
        "failed": 5,
        "skipped": 0,
        "todo": 0,
        "total": 229
      },
      "tests": {
        "passed": 3129,
        "failed": 10,
        "skipped": 0,
        "todo": 0,
        "total": 3151
      },
      "errors": 32,
      "crashes": {
        "oom": 4,
        "workerExit": 4
      },
      "durationS": 310.62,
      "buckets": {
        "transform": 20.82,
        "setup": 0.953,
        "import": 287.26,
        "tests": 856.94,
        "environment": 29.97
      },
      "failedFiles": [
        "src/cms.test.ts",
        "src/audit.test.tsx",
        "src/impact.test.tsx",
        "src/meter.test.tsx",
        "src/meter-portal.test.tsx"
      ],
      "firstErrors": [
        "src/cms.test.ts: Error: Cannot redefine property: window",
        "src/audit.test.tsx: TypeError: Cannot redefine property: location",
        "src/meter.test.tsx: TypeError: Cannot read properties of undefined (reading 'subtle')"
      ]
    },
    {
      "at": "2026-11-27T14:40:00.000Z",
      "wallS": 268.905,
      "exitCode": 1,
      "nodeBefore": 9,
      "cpuBeforePct": 20,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 15859,
      "hasSummary": true,
      "files": {
        "passed": 220,
        "failed": 5,
        "skipped": 0,
        "todo": 0,
        "total": 229
      },
      "tests": {
        "passed": 3101,
        "failed": 10,
        "skipped": 0,
        "todo": 0,
        "total": 3160
      },
      "errors": 32,
      "crashes": {
        "oom": 4,
        "workerExit": 4
      },
      "durationS": 267.3,
      "buckets": {
        "transform": 16.5,
        "setup": 0.948,
        "import": 256.28,
        "tests": 727.27,
        "environment": 19.46
      },
      "failedFiles": [
        "src/cms.test.ts",
        "src/audit.test.tsx",
        "src/impact.test.tsx",
        "src/meter.test.tsx",
        "src/meter-portal.test.tsx"
      ],
      "firstErrors": [
        "src/cms.test.ts: Error: Cannot redefine property: window",
        "src/audit.test.tsx: TypeError: Cannot redefine property: location",
        "src/meter.test.tsx: TypeError: Cannot read properties of undefined (reading 'subtle')"
      ]
    },
    {
      "at": "2026-11-27T14:58:00.000Z",
      "wallS": 268.282,
      "exitCode": 1,
      "nodeBefore": 9,
      "cpuBeforePct": 8,
      "underLoad": false,
      "peakNodeMemMbAllProcesses": 16192,
      "hasSummary": true,
      "files": {
        "passed": 220,
        "failed": 5,
        "skipped": 0,
        "todo": 0,
        "total": 229
      },
      "tests": {
        "passed": 3122,
        "failed": 10,
        "skipped": 0,
        "todo": 0,
        "total": 3168
      },
      "errors": 32,
      "crashes": {
        "oom": 4,
        "workerExit": 4
      },
      "durationS": 266.58,
      "buckets": {
        "transform": 15.89,
        "setup": 10.59,
        "import": 246.39,
        "tests": 719.16,
        "environment": 19.52
      },
      "failedFiles": [
        "src/cms.test.ts",
        "src/audit.test.tsx",
        "src/impact.test.tsx",
        "src/meter.test.tsx",
        "src/meter-portal.test.tsx"
      ],
      "firstErrors": [
        "src/cms.test.ts: Error: Cannot redefine property: window",
        "src/audit.test.tsx: TypeError: Cannot redefine property: location",
        "src/meter.test.tsx: TypeError: Cannot read properties of undefined (reading 'subtle')"
      ]
    }
  ]
}
EOF
