// node --test plugins/vitest-speed/skills/vitest-speed/scripts/test/*.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compareCells, formatCompare, parseSummary, runProblems, toSeconds } from '../bench-cell.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BENCH = path.join(HERE, '..', 'bench-cell.mjs')
const fixture = (name) => readFileSync(path.join(HERE, 'fixtures', name), 'utf8')

// Run record in the shape bench-cell.mjs writes. Defaults: green, quiet, 3185 tests in 229 files.
function run(over = {}) {
  const total = over.total ?? 3185
  return {
    at: over.at ?? '2026-11-27T10:00:00.000Z',
    wallS: over.wallS ?? 400,
    exitCode: over.exitCode ?? 0,
    cpuBeforePct: over.cpu ?? 10,
    underLoad: over.underLoad ?? false,
    hasSummary: over.hasSummary ?? true,
    files: { passed: 229, failed: 0, skipped: 0, todo: 0, total: 229, ...over.files },
    tests: { passed: total, failed: 0, skipped: 0, todo: 0, total, ...over.tests },
    errors: over.errors ?? 0,
    crashes: over.crashes ?? { oom: 0, workerExit: 0 },
    buckets: over.buckets ?? { transform: 10, setup: 1, import: 100, tests: 300, environment: 100 },
  }
}
// Three interleaved pairs: A at :00, B at :01, A at :02 ...
function cells(aWalls, bWalls, over = {}) {
  const at = (i) => `2026-11-27T10:0${i}:00.000Z`
  const A = { label: 'base', runs: aWalls.map((w, i) => run({ wallS: w, at: at(2 * i), ...over.A })) }
  const B = { label: 'cand', runs: bWalls.map((w, i) => run({ wallS: w, at: at(2 * i + 1), ...over.B })) }
  return [A, B]
}

test('toSeconds reads ms, s and the defensive minute form', () => {
  assert.equal(toSeconds('953ms'), 0.953)
  assert.equal(toSeconds('434.78s'), 434.78)
  assert.equal(toSeconds('1m 5s'), 65)
  assert.ok(Number.isNaN(toSeconds('soon')))
})

test('parseSummary: a green forks run (saved log excerpt)', () => {
  const r = parseSummary(fixture('green-forks.txt'))
  assert.equal(r.hasSummary, true)
  assert.deepEqual(r.files, { passed: 229, failed: 0, skipped: 0, todo: 0, total: 229 })
  assert.deepEqual(r.tests, { passed: 3185, failed: 0, skipped: 0, todo: 0, total: 3185 })
  assert.equal(r.errors, 0)
  assert.equal(r.durationS, 434.78)
  assert.deepEqual(r.buckets, { transform: 16.04, setup: 1.27, import: 555.29, tests: 718.64, environment: 360.52 })
  assert.deepEqual(r.crashes, { oom: 0, workerExit: 0 })
  assert.deepEqual(runProblems({ ...r, exitCode: 0 }), [])
})

test('parseSummary: millisecond buckets (setup 911ms)', () => {
  const r = parseSummary(fixture('mixed-green.txt'))
  assert.equal(r.buckets.setup, 0.911)
  assert.equal(r.buckets.import, 338.79)
  assert.equal(r.tests.total, 3185)
})

test('parseSummary: colour codes and CRLF do not change the result', () => {
  const plain = parseSummary(fixture('green-forks.txt'))
  const ansi = parseSummary(fixture('green-ansi-crlf.txt'))
  assert.deepEqual(ansi.tests, plain.tests)
  assert.deepEqual(ansi.files, plain.files)
  assert.equal(ansi.durationS, plain.durationS)
  assert.deepEqual(ansi.buckets, plain.buckets)
})

test('parseSummary: a vmForks run that lost workers (saved log excerpt)', () => {
  const r = parseSummary(fixture('vm-oom-lost-tests.txt'))
  assert.deepEqual(r.files, { passed: 220, failed: 5, skipped: 0, todo: 0, total: 229 })
  assert.deepEqual(r.tests, { passed: 3129, failed: 10, skipped: 0, todo: 0, total: 3151 })
  assert.equal(r.errors, 32)
  assert.equal(r.crashes.oom, 1)
  assert.equal(r.crashes.workerExit, 1)
  const problems = runProblems({ ...r, exitCode: 1 })
  assert.ok(problems.some((p) => /12 tests have no result/.test(p)), problems.join('\n'))
  assert.ok(problems.some((p) => /4 files have no result/.test(p)))
  assert.ok(problems.some((p) => /out-of-memory/.test(p)))
})

test('parseSummary: no summary line means the run died', () => {
  const r = parseSummary('FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n')
  assert.equal(r.hasSummary, false)
  assert.ok(runProblems({ ...r, exitCode: 134 }).some((p) => /no summary/.test(p)))
})

test('compare: same tests, green, quiet, faster than 10 % in all 3 pairs -> ACCEPT', () => {
  const [A, B] = cells([400, 410, 405], [300, 320, 310])
  const r = compareCells(A, B)
  assert.equal(r.verdict, 'ACCEPT')
  assert.deepEqual(r.problems, [])
})

test('compare: a median that passes but one pair at -6 % -> REVERT (the rule is every pair)', () => {
  const [A, B] = cells([100, 120, 110], [88, 113, 96])
  const r = compareCells(A, B)
  assert.equal(r.verdict, 'REVERT')
  assert.match(r.reasons.join(' '), /not faster by more than 10 %/)
})

test('compare: fewer tests in B -> INVALID even when B is 38 % faster', () => {
  const [A, B] = cells([437, 433, 440], [269, 268, 270], { B: { total: 3151, tests: { passed: 3151 } } })
  const r = compareCells(A, B)
  assert.equal(r.verdict, 'INVALID')
  assert.ok(r.problems.some((p) => /TEST TOTALS DIFFER: A ran 3185 tests, B ran 3151/.test(p)), r.problems.join('\n'))
  assert.match(formatCompare(r), /INVALID COMPARISON/)
})

test('compare: B totals that change from run to run are reported', () => {
  const [A, B] = cells([400, 400, 400], [300, 300, 300])
  B.runs[0].tests.total = 3151
  B.runs[0].tests.passed = 3151
  const r = compareCells(A, B)
  assert.equal(r.verdict, 'INVALID')
  assert.ok(r.problems.some((p) => /different number of tests in each run: 3151 \/ 3185 \/ 3185/.test(p)))
})

test('compare: unhandled errors make the cell INVALID even when every test passed', () => {
  const [A, B] = cells([400, 400, 400], [300, 300, 300], { B: { errors: 3, exitCode: 1 } })
  const r = compareCells(A, B)
  assert.equal(r.verdict, 'INVALID')
  assert.ok(r.problems.some((p) => /unhandled errors/.test(p)))
})

test('compare: a run without a summary line is INVALID', () => {
  const [A, B] = cells([400, 400, 400], [300, 300, 300])
  B.runs[1] = run({ hasSummary: false, exitCode: 134, at: B.runs[1].at })
  assert.equal(compareCells(A, B).verdict, 'INVALID')
})

test('compare: a red baseline is INVALID too', () => {
  const [A, B] = cells([400, 400, 400], [300, 300, 300], { A: { tests: { failed: 2, passed: 3183 }, exitCode: 1 } })
  const r = compareCells(A, B)
  assert.equal(r.verdict, 'INVALID')
  assert.ok(r.problems.some((p) => p.startsWith('A ')))
})

test('compare: fewer than 3 pairs -> INCONCLUSIVE', () => {
  const [A, B] = cells([400], [300])
  assert.equal(compareCells(A, B).verdict, 'INCONCLUSIVE')
})

test('compare: a pair under load is INCONCLUSIVE unless --allow-load', () => {
  const [A, B] = cells([400, 400, 400], [300, 300, 300])
  A.runs[0].underLoad = true
  assert.equal(compareCells(A, B).verdict, 'INCONCLUSIVE')
  const allowed = compareCells(A, B, { allowLoad: true })
  assert.equal(allowed.verdict, 'ACCEPT')
  assert.ok(allowed.warnings.some((w) => /under load/.test(w)))
})

test('compare: runs that are not interleaved get a warning', () => {
  const [A, B] = cells([400, 400, 400], [300, 300, 300])
  A.runs.forEach((r, i) => (r.at = `2026-11-27T09:0${i}:00.000Z`)) // all of A first
  const r = compareCells(A, B)
  assert.ok(r.warnings.some((w) => /not interleaved/.test(w)))
})

test('CLI: --compare exits 3 and prints the totals problem when the totals differ', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bench-cell-test-'))
  try {
    const [A, B] = cells([437, 433, 440], [269, 268, 270], { B: { total: 3151, tests: { passed: 3151 } } })
    writeFileSync(path.join(dir, 'a.json'), JSON.stringify(A))
    writeFileSync(path.join(dir, 'b.json'), JSON.stringify(B))
    const r = spawnSync(process.execPath, [BENCH, '--compare', path.join(dir, 'a.json'), path.join(dir, 'b.json')], { encoding: 'utf8' })
    assert.equal(r.status, 3, r.stdout + r.stderr)
    assert.match(r.stdout, /TEST TOTALS DIFFER/)
    assert.match(r.stdout, /VERDICT: INVALID/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI: --compare exits 0 on ACCEPT and --help exits 0', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bench-cell-test-'))
  try {
    const [A, B] = cells([400, 410, 405], [300, 320, 310])
    writeFileSync(path.join(dir, 'a.json'), JSON.stringify(A))
    writeFileSync(path.join(dir, 'b.json'), JSON.stringify(B))
    const ok = spawnSync(process.execPath, [BENCH, '--compare', path.join(dir, 'a.json'), path.join(dir, 'b.json')], { encoding: 'utf8' })
    assert.equal(ok.status, 0, ok.stdout + ok.stderr)
    assert.equal(spawnSync(process.execPath, [BENCH, '--help'], { encoding: 'utf8' }).status, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
