# Lever B: pools (`vmForks` for most files, `forks` for the few that cannot run in a VM)

Use it when `environment` and `import` are large across many files (booting jsdom once per file). Evidence: ONE project (229 files, 3,185 tests), Vitest 4.1.12, Node 24.11.0, Windows 11, `--maxWorkers=4`, a fresh worktree. Repeat the experiment on your project: a pool change is never adopted from someone else's numbers.

## Round 1: plain `vmForks` is faster and not adoptable

`node node_modules/vitest/vitest.mjs run --maxWorkers=4 --pool=forks` against `--pool=vmForks`, three runs each, interleaved. Medians:

| Measure | `forks` | `vmForks` | Delta |
|---|---:|---:|---:|
| Wall | 436.7 s | 268.9 s | -38 % |
| Worker time (sum of buckets) | 1,652 s | 1,020 s | -38 % |
| import | 555 s | 256 s | -54 % |
| environment | 361 s | 19.5 s | -95 % |
| tests | 719 s | 727 s | +1 % |

The 38 % cannot be taken. By rules 5 and 6 of the skill the cell failed:

| | `forks` (3 runs) | `vmForks` (3 runs) |
|---|---|---|
| Exit code | 0, 0, 0 | 1, 1, 1 |
| Files with a result | 229 of 229 | 225 of 229 |
| Tests in the summary line | 3,185 each | 3,151, 3,160, 3,168 |
| Tests failed | 0 | 10 in every run |

- Memory: in every `vmForks` run 4 workers died with `FATAL ERROR: Reached heap limit ... JavaScript heap out of memory` (heap stuck at about 4,076 MB, Node's cap), reported as `Worker exited unexpectedly`. Tests vanish silently: the files lost are whichever were running when the cap hit, so the count changes from run to run. The default `vmMemoryLimit` (RAM divided by workers, about 7.9 GB on that machine) is above the cap, so it never triggers.
- Failures: the same 10 tests in 5 files, because some code cannot run in the VM context: a test that redefines `window` or `location` (`Cannot redefine property`), `crypto.subtle` undefined, `performance.getEntriesByType` not defined.
- An invalid first `forks` run (630 s, 2,829 tests) came from a fresh worktree without its workspace packages built: 12 files failed at import. Not counted.
- Limits: one repo, one machine, one of three pairs under load.

## Round 2: mixed pools and a memory limit, adoptable with conditions

Config (generic form of the diff that was tested; names made up):

```ts
import { configDefaults, defineConfig } from 'vitest/config'

// Files that cannot run in the VM context. One reason per line; this list is the fragile part.
const FORKS_ONLY = [
  'src/cms.test.ts', //          Cannot redefine property: window
  'src/audit-view.test.tsx', //  Cannot redefine property: location
  'src/meter-app.test.tsx', //   crypto.subtle is undefined in the VM context
  'src/meter-portal.test.tsx', // performance.getEntriesByType is not defined in the VM context
  'src/sites.test.tsx', //       passes, but leaves an unhandled crypto.subtle rejection: Vitest exits 1
]
const ALL_TESTS = ['src/**/*.test.{ts,tsx}'] // moved here from the root `include`

export default defineConfig({
  test: {
    vmMemoryLimit: '2GB', // ROOT config only: a value inside a project is ignored
    projects: [
      { extends: true, test: { name: 'vm', pool: 'vmForks', include: ALL_TESTS, exclude: [...configDefaults.exclude, ...FORKS_ONLY] } },
      { extends: true, test: { name: 'forks', pool: 'forks', include: FORKS_ONLY } },
    ],
    // no root `include`: with extends: true it is concatenated with each project's
  },
})
```

Result with 224 files on `vmForks` and 8 on `forks`: all 3,185 tests in 229 files green, exit 0, no out-of-memory crash, in 4 of 4 runs. Wall 284.0 s (under load), 284.8 s (quiet), 316.7 s against one same-day `forks` run of 422.2 s (quiet): median -32.5 %. Worker time 1,112 s against 1,608 s (-31 %). environment 425 to 66 s, import 539 to 339 s, tests 624 to 704 s. Against the round 1 `forks` medians (436.7 s) the wall delta is -34.8 %, and it is faster in every run-by-run pairing (-57, -35, -27 %; paired by run number, not interleaved).

Strictness check: the decision rule of this skill (three interleaved quiet pairs) was not fully met in round 2: the baseline is a single same-day run and one of the three mixed runs was under load. `bench-cell.mjs --compare` on those two cells answers INCONCLUSIVE. Read it as strong evidence from one project; repeat it before adopting.

## Traps

1. `vmMemoryLimit` is read from the root config only. In a project it does nothing.
2. The default limit never triggers under Node's heap cap, so set it explicitly. Only `2GB` was tried; other values are not verified.
3. `extends: true` concatenates the root `include` with the project's. If you leave it at the root, files run twice.
4. A file that cannot run in the VM context stays on `forks`. Find them by running everything on `vmForks` once: collect the failing files, and the files that pass but leave unhandled errors (Vitest exits 1 on them).
5. A pool change must run the same number of files and tests as the baseline (rule 6). Compare the summary totals, not only "all green".
6. Cap `maxWorkers` to what you measured (4 here). Peak node memory machine-wide, with other agents included, was about 3.6-3.7 GB with `forks`, 7-9 GB with the mixed config and about 16 GB with plain `vmForks`. An order of magnitude only.
7. Fragility: a new test that redefines `window` or `location` or uses `crypto.subtle` must be added to the `forks` list, or it fails in the VM project.

## Other options (not measured here)

`threads`, `deps.optimizer`, barrel imports (`experimental.importDurations.print`) and `isolate: false` were candidates in the design and were NOT measured. Treat each as an experiment with a revert. `isolate: false` is never allowed on files that use `vi.mock`, fake timers, `stubEnv` or `stubGlobal`: state leaks between files.

## Not verified

Other `vmMemoryLimit` values, more than 4 runs, watch mode, `--changed`, coverage, the turbo or CI invocation, other operating systems, and a `maxWorkers` other than 4.
