import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { BAR, aggregate, createAuditor, formatAudit } from '../timer-audit-core.mjs'
import { durationsFromReport, readJsonl, wrapperConfig } from '../timer-audit.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// A target object with the real timer functions, so the test does not touch globalThis.
const makeTarget = () => ({ setTimeout, clearTimeout, setInterval, clearInterval })

test('createAuditor counts created, fired and cleared per test and per delay', async () => {
  const a = createAuditor()
  const target = makeTarget()
  a.install(target)
  a.begin('test one')
  const fired = []
  target.setTimeout(() => fired.push('a'), 20)
  const cancelled = target.setTimeout(() => fired.push('never'), 20)
  target.setTimeout(() => fired.push('b'), 0)
  target.clearTimeout(cancelled)
  await wait(60)
  a.end()
  a.begin('test two')
  target.setTimeout(() => fired.push('c'), 30)
  await wait(70)
  a.end()
  a.restoreAll()
  assert.deepEqual(fired.sort(), ['a', 'b', 'c'])
  const snap = a.snapshot()
  const one = snap.tests.find((t) => t.name === 'test one')
  const two = snap.tests.find((t) => t.name === 'test two')
  assert.deepEqual(one.created, { 20: 2, 0: 1 })
  assert.deepEqual(one.fired, { 20: 1, 0: 1 })
  assert.deepEqual(one.cleared, { 20: 1 })
  assert.deepEqual(two.created, { 30: 1 })
  assert.deepEqual(two.fired, { 30: 1 })
})

test('createAuditor keeps behaviour: arguments, this, string callbacks and return handles work', async () => {
  const a = createAuditor()
  const target = makeTarget()
  a.install(target)
  a.begin('x')
  let got
  const handle = target.setTimeout((x, y) => (got = x + y), 5, 1, 2)
  assert.ok(handle !== undefined)
  await wait(30)
  a.end()
  a.restoreAll()
  assert.equal(got, 3)
  assert.equal(target.setTimeout, setTimeout, 'restoreAll puts the originals back')
})

test('createAuditor: timers made outside a test are kept apart; a timer cleared after it fired is not counted as cleared', async () => {
  const a = createAuditor()
  const target = makeTarget()
  a.install(target)
  const h = target.setTimeout(() => {}, 10)
  await wait(40)
  target.clearTimeout(h)
  a.restoreAll()
  const snap = a.snapshot()
  assert.deepEqual(snap.outside.created, { 10: 1 })
  assert.deepEqual(snap.outside.fired, { 10: 1 })
  assert.deepEqual(snap.outside.cleared, {})
})

test('createAuditor counts setInterval ticks as firings and a clear as cleared', async () => {
  const a = createAuditor()
  const target = makeTarget()
  a.install(target)
  a.begin('poll')
  const h = target.setInterval(() => {}, 15)
  await wait(80)
  target.clearInterval(h)
  a.end()
  a.restoreAll()
  const t = a.snapshot().tests[0]
  assert.equal(t.created['15i'], 1)
  assert.ok(t.fired['15i'] >= 2)
  assert.equal(t.cleared['15i'], 1)
})

// The Nuevo case of the evidence: 211 debounce timers created, 27 fired, in a file of 116 tests.
test('aggregate: created is not fired; the bound uses fired timers only and never passes the measured time', () => {
  const files = [
    {
      file: 'a.test.tsx',
      tests: [
        { name: 'waits twice', created: { 250: 4, 0: 30, 1000: 1 }, fired: { 250: 2, 0: 25 }, cleared: { 250: 2, 1000: 1 } },
        { name: 'overlap', created: { 250: 1, 400: 1 }, fired: { 250: 1, 400: 1 }, cleared: {} },
        { name: 'no timers', created: { 0: 2 }, fired: { 0: 2 }, cleared: {} },
      ],
    },
  ]
  const a = aggregate(files, { 'waits twice': 900, overlap: 500, 'no timers': 10 }, { minMs: 50 })
  const d250 = a.delays.find((r) => r.ms === 250)
  assert.deepEqual([d250.created, d250.fired, d250.cleared, d250.testsFired], [5, 3, 2, 2])
  // waits twice: 2 x 250 = 500; overlap: 250 + 400 = 650 but capped at its own 500 ms; no timers: 0
  assert.equal(a.boundMs, 1000)
  assert.equal(a.sumMs, 1410)
  assert.equal(Math.round(a.boundShare * 100), 71)
  assert.equal(a.testsTouching, 2)
  assert.equal(a.otherTests, 1)
  assert.equal(a.otherSumMs, 10)
  assert.equal(a.delays.find((r) => r.ms === 1000).fired, 0, 'a library timeout that never fires adds no waiting')
})

test('aggregate: timers below min-ms are listed but not counted', () => {
  const a = aggregate([{ file: 'f', tests: [{ name: 't', created: { 20: 5 }, fired: { 20: 5 }, cleared: {} }] }], { t: 100 }, { minMs: 50 })
  assert.equal(a.boundMs, 0)
  assert.equal(a.delays.length, 1)
})

test('formatAudit says stop below the 20 % bar and go at or above it', () => {
  const low = aggregate([{ file: 'f', tests: [{ name: 't', created: { 250: 27 }, fired: { 250: 27 }, cleared: {} }, ...Array.from({ length: 9 }, (_, i) => ({ name: 'u' + i, created: {}, fired: {}, cleared: {} }))] }], { t: 40000, ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['u' + i, 25000])) })
  assert.ok(low.boundShare < BAR)
  assert.match(formatAudit(low), /Below the 20 % bar: stop/)
  const high = aggregate([{ file: 'f', tests: [{ name: 't', created: { 250: 3 }, fired: { 250: 3 }, cleared: {} }] }], { t: 1000 })
  assert.match(formatAudit(high), /At or above the 20 % bar/)
})

test('wrapperConfig merges the project config under our setup file and handles function configs', () => {
  const text = wrapperConfig({ baseImport: '../vitest.config.ts', setupFile: 'C:/p/.timer-audit-tmp-1/timer-audit.setup.mjs' })
  assert.match(text, /import \{ mergeConfig \} from 'vitest\/config'/)
  assert.match(text, /import base from "\.\.\/vitest\.config\.ts"/)
  assert.match(text, /setupFiles: \["C:\/p\/\.timer-audit-tmp-1\/timer-audit\.setup\.mjs"\]/)
  assert.match(text, /typeof base === "function"/)
  assert.match(wrapperConfig({ baseImport: null, setupFile: 'x.mjs' }), /export default extra/)
})

test('durationsFromReport and readJsonl', () => {
  const m = durationsFromReport({ testResults: [{ assertionResults: [{ fullName: 'a b', duration: 12.5 }, { title: 'only title', duration: 3 }] }] })
  assert.equal(m.get('a b'), 12.5)
  assert.equal(m.get('only title'), 3)
  assert.deepEqual(readJsonl('{"a":1}\n\n{"a":2}\n'), [{ a: 1 }, { a: 2 }])
})

test('CLI: report re-aggregates a saved audit file; --help exits 0; an unknown command exits 2', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'timer-audit-test-'))
  try {
    const cli = path.join(HERE, '..', 'timer-audit.mjs')
    writeFileSync(path.join(dir, 'audit.jsonl'), JSON.stringify({ file: 'f', tests: [{ name: 't', created: { 250: 2 }, fired: { 250: 1 }, cleared: { 250: 1 } }], outside: {} }) + '\n')
    writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ testResults: [{ assertionResults: [{ fullName: 't', duration: 1000 }] }] }))
    const r = spawnSync(process.execPath, [cli, 'report', path.join(dir, 'audit.jsonl'), '--durations', path.join(dir, 'report.json')], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /250 +2 +1 +1 +1/)
    assert.match(r.stdout, /25\.0 %/)
    assert.equal(spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' }).status, 0)
    assert.equal(spawnSync(process.execPath, [cli, 'nope'], { encoding: 'utf8' }).status, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
