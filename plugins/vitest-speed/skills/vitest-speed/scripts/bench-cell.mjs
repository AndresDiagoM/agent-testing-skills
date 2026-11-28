#!/usr/bin/env node
// bench-cell.mjs: run one experiment cell (a Vitest command) N times and record the measures, then compare two cells.
// A comparison is only valid when both cells ran THE SAME NUMBER OF TESTS and stayed green: it fails loudly otherwise.
// Plain ESM, Node 20+, no dependencies, no network. It runs the command you give it: read the command before you run it.
import { spawn, execSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const USAGE = `bench-cell.mjs: one experiment cell = one Vitest command run N times; then compare two cells.

Run a cell (appends runs to <out>/<label>.json, so A/B runs can be interleaved by calling it once per run):
  node bench-cell.mjs <label> "<command>" <runs> [--out dir] [--cwd dir] [--allow-load] [--max-node N] [--max-cpu N]
  e.g. node bench-cell.mjs forks "node node_modules/vitest/vitest.mjs run --maxWorkers=4 --pool=forks" 1

Compare two cells (A = baseline, B = candidate):
  node bench-cell.mjs --compare a.json b.json [--allow-load] [--threshold 10] [--json]

Exit codes of --compare: 0 ACCEPT, 1 REVERT, 3 INVALID (different test totals, failures, crashes, no summary), 4 INCONCLUSIVE
(fewer than 3 interleaved pairs, or a pair under load without --allow-load). 2 = usage error.
A cell refuses to start when the machine is busy (more than --max-node node processes, default 12, or CPU above --max-cpu %,
default 40: defaults tuned on one machine) unless --allow-load is given; then the run is labelled "underLoad".`

const THRESHOLD = 10
const BUCKETS = ['transform', 'setup', 'import', 'tests', 'environment']

export const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
export const median = (a) => {
  const s = [...a].sort((x, y) => x - y)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** "661.66s", "953ms", "1m 5s" to seconds. Vitest prints ms and s; the minute form is accepted defensively. */
export function toSeconds(text) {
  let total = 0
  let seen = false
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(ms|s|m|h)\b/g)) {
    seen = true
    const v = Number(m[1])
    total += m[2] === 'ms' ? v / 1000 : v * { s: 1, m: 60, h: 3600 }[m[2]]
  }
  return seen ? Math.round(total * 1e6) / 1e6 : NaN
}

function counts(line) {
  const o = { passed: 0, failed: 0, skipped: 0, todo: 0, total: 0 }
  for (const m of line.matchAll(/(\d+) (passed|failed|skipped|todo)/g)) o[m[2]] = Number(m[1])
  o.total = Number(line.match(/\((\d+)\)/)?.[1] ?? 0)
  return o
}

/**
 * Parse the end of a Vitest run: the "Test Files", "Tests", "Errors" and "Duration" lines, plus worker crash markers.
 * `hasSummary` is false when the summary is missing (the run was killed or crashed before printing it).
 */
export function parseSummary(rawText) {
  const t = stripAnsi(rawText)
  const grab = (re) => t.match(re)?.[1] ?? ''
  const r = {}
  const filesLine = grab(/^\s*Test Files\s+(.*)$/m)
  const testsLine = grab(/^\s*Tests\s+(.*)$/m)
  r.hasSummary = filesLine !== '' && testsLine !== ''
  r.files = counts(filesLine)
  r.tests = counts(testsLine)
  r.errors = Number(grab(/^\s*Errors\s+(\d+)\s+errors?/m)) || 0
  const d = t.match(/^\s*Duration\s+([^()\n]+?)\s*\((.*)\)\s*$/m)
  if (d) {
    r.durationS = toSeconds(d[1])
    r.buckets = {}
    for (const m of d[2].matchAll(/(\w+)\s+((?:\d+(?:\.\d+)?\s*(?:ms|s|m|h)\b\s*)+)/g)) r.buckets[m[1]] = toSeconds(m[2])
  }
  r.crashes = {
    oom: (t.match(/JavaScript heap out of memory/g) ?? []).length,
    workerExit: (t.match(/Worker exited unexpectedly/g) ?? []).length,
  }
  r.failedFiles = [...new Set([...t.matchAll(/^\s*(?:FAIL|❯)\s+(\S+\.test\.[cm]?[jt]sx?)/gm)].map((m) => m[1]))]
  r.firstErrors = [...t.matchAll(/^\s*(?:FAIL|❯)\s+(\S+\.test\.[cm]?[jt]sx?)[^\n]*\n(?:[^\n]*\n){0,6}?\s*((?:\w*Error|AssertionError)[^\n]*)/gm)]
    .slice(0, 200)
    .map((m) => `${m[1]}: ${m[2].trim()}`)
  return r
}

const workerTime = (run) => Object.values(run.buckets ?? {}).reduce((a, b) => a + b, 0)
const pct = (a, b) => ((b - a) / a) * 100
const range = (xs) => (new Set(xs).size === 1 ? String(xs[0]) : `${Math.min(...xs)}..${Math.max(...xs)}`)

/** Does a run count as green? Exit code 0, no failed test or file, no unhandled error (Vitest exits 1 on those). */
export function runProblems(run) {
  const p = []
  if (!run.hasSummary) p.push('no summary line (the run was killed or crashed before printing it)')
  if (run.exitCode !== 0) p.push(`exit code ${run.exitCode}`)
  if (run.tests?.failed > 0) p.push(`${run.tests.failed} failed tests`)
  if (run.files?.failed > 0) p.push(`${run.files.failed} failed files`)
  if (run.errors > 0) p.push(`${run.errors} unhandled errors`)
  if (run.crashes?.oom > 0) p.push(`${run.crashes.oom} out-of-memory crashes`)
  if (run.crashes?.workerExit > 0) p.push(`${run.crashes.workerExit} worker exits`)
  // The summary total counts every test the plan contained; a result is missing for the rest (workers died, files never reported).
  for (const [what, c] of [['tests', run.tests], ['files', run.files]]) {
    if (!c) continue
    const got = c.passed + c.failed + c.skipped + c.todo
    if (run.hasSummary && got < c.total) p.push(`${c.total - got} ${what} have no result (summary total ${c.total}, accounted ${got})`)
  }
  return p
}

/**
 * Compare two cells. Verdicts: INVALID (totals differ, failures, crashes: the numbers cannot be used), INCONCLUSIVE (not enough
 * clean data), REVERT (valid but not faster by more than `threshold` % in every pair), ACCEPT.
 */
export function compareCells(A, B, { allowLoad = false, threshold = THRESHOLD } = {}) {
  const problems = []
  const warnings = []
  // Cells recorded by an older draft have no hasSummary, errors or crashes fields.
  for (const c of [A, B])
    c.runs = c.runs.map((r) => ({ hasSummary: Boolean(r.tests?.total), errors: 0, crashes: { oom: 0, workerExit: 0 }, ...r }))
  const cells = [['A', A], ['B', B]]

  for (const [name, c] of cells) {
    // One line per kind of problem: "B (vmForks) runs 1, 2, 3: exit code 1".
    const grouped = new Map()
    c.runs.forEach((run, i) => {
      for (const msg of runProblems(run)) {
        const key = msg.replace(/\d+/g, '#')
        const g = grouped.get(key) ?? { msgs: [], runs: [] }
        g.msgs.push(msg)
        g.runs.push(i + 1)
        grouped.set(key, g)
      }
    })
    for (const g of grouped.values()) {
      const same = new Set(g.msgs).size === 1
      problems.push(`${name} (${c.label}) run${g.runs.length > 1 ? 's' : ''} ${g.runs.join(', ')}: ${same ? g.msgs[0] : g.msgs[0] + ' (numbers vary between runs: ' + g.msgs.map((m) => m.match(/\d+/)?.[0]).join(' / ') + ')'}`)
    }
    const totals = c.runs.filter((r) => r.hasSummary).map((r) => r.tests.total)
    if (new Set(totals).size > 1) problems.push(`${name} (${c.label}) ran a different number of tests in each run: ${totals.join(' / ')}`)
    const fileTotals = c.runs.filter((r) => r.hasSummary).map((r) => r.files.total)
    if (new Set(fileTotals).size > 1) problems.push(`${name} (${c.label}) ran a different number of files in each run: ${fileTotals.join(' / ')}`)
  }
  const tA = A.runs.filter((r) => r.hasSummary).map((r) => r.tests.total)
  const tB = B.runs.filter((r) => r.hasSummary).map((r) => r.tests.total)
  const fA = A.runs.filter((r) => r.hasSummary).map((r) => r.files.total)
  const fB = B.runs.filter((r) => r.hasSummary).map((r) => r.files.total)
  if (tA.length && tB.length && new Set([...tA, ...tB]).size > 1)
    problems.push(`TEST TOTALS DIFFER: A ran ${range(tA)} tests, B ran ${range(tB)}. A pool or config change must run the same tests as the baseline.`)
  if (fA.length && fB.length && new Set([...fA, ...fB]).size > 1) problems.push(`FILE TOTALS DIFFER: A ran ${range(fA)} files, B ran ${range(fB)}.`)

  const metric = [
    ['wall', (r) => r.wallS],
    ['worker time (sum of buckets)', workerTime],
  ]
  const rows = [
    ...metric.map(([n, k]) => [n + ' s', median(A.runs.map(k)), median(B.runs.map(k))]),
    ...BUCKETS.map((b) => [b + ' s', median(A.runs.map((r) => r.buckets?.[b] ?? 0)), median(B.runs.map((r) => r.buckets?.[b] ?? 0))]),
    ['tests run', median(A.runs.map((r) => r.tests?.total ?? 0)), median(B.runs.map((r) => r.tests?.total ?? 0))],
  ]

  const n = Math.min(A.runs.length, B.runs.length)
  const pairs = Object.fromEntries(metric.map(([name, k]) => [name, Array.from({ length: n }, (_, i) => pct(k(A.runs[i]), k(B.runs[i])))]))
  const loadPairs = Array.from({ length: n }, (_, i) => Boolean(A.runs[i].underLoad || B.runs[i].underLoad))

  // Interleaving check: merged by start time the runs should alternate A, B, A, B...
  const merged = [...A.runs.map((r) => ['A', r.at]), ...B.runs.map((r) => ['B', r.at])].filter((x) => x[1]).sort((x, y) => (x[1] < y[1] ? -1 : 1))
  if (merged.length === 2 * n && merged.some((x, i) => i > 0 && x[0] === merged[i - 1][0])) warnings.push('the runs of A and B were not interleaved (A, B, A, B...): a change in machine load can look like a gain')
  if (A.runs.some((r) => r.cpuBeforePct === undefined)) warnings.push('no load information in A')

  let verdict
  const reasons = []
  if (problems.length) {
    verdict = 'INVALID'
    reasons.push('the numbers of a cell that lost tests, failed or crashed cannot be used to accept a change')
  } else if (n < 3) {
    verdict = 'INCONCLUSIVE'
    reasons.push(`needs 3 interleaved pairs, got ${n}`)
  } else if (loadPairs.some(Boolean) && !allowLoad) {
    verdict = 'INCONCLUSIVE'
    reasons.push(`${loadPairs.filter(Boolean).length} of ${n} pairs ran under load: repeat on a quiet machine, or pass --allow-load to treat it as a warning`)
  } else {
    if (loadPairs.some(Boolean)) warnings.push(`${loadPairs.filter(Boolean).length} of ${n} pairs ran under load (allowed)`)
    const winners = Object.entries(pairs).filter(([, d]) => d.every((v) => v < -threshold)).map(([k]) => k)
    verdict = winners.length ? 'ACCEPT' : 'REVERT'
    reasons.push(winners.length ? `B is faster by more than ${threshold} % in every pair on: ${winners.join(', ')}` : `B is not faster by more than ${threshold} % in every pair (per pair: ${Object.entries(pairs).map(([k, d]) => `${k} ${d.map((v) => v.toFixed(1)).join(' / ')}`).join('; ')})`)
  }
  return { A: A.label, B: B.label, rows, pairs, loadPairs, problems, warnings, verdict, reasons, threshold }
}

export function formatCompare(r) {
  const out = []
  out.push(`A=${r.A} (baseline)  B=${r.B} (candidate)`)
  for (const [name, a, b] of r.rows) out.push(`${name.padEnd(32)} A ${a.toFixed(1).padStart(8)}  B ${b.toFixed(1).padStart(8)}  delta ${a ? pct(a, b).toFixed(1).padStart(6) : '   n/a'} %`)
  for (const [name, d] of Object.entries(r.pairs)) out.push(`${name} per-pair delta %: ${d.map((v) => v.toFixed(1)).join(', ')}`)
  out.push(`pairs under load: ${r.loadPairs.map((x) => (x ? 'yes' : 'no')).join(', ')}`)
  for (const w of r.warnings) out.push(`warning: ${w}`)
  if (r.problems.length) {
    out.push('', '!!! INVALID COMPARISON !!!')
    for (const p of r.problems) out.push(`  - ${p}`)
  }
  out.push('', `VERDICT: ${r.verdict}. ${r.reasons.join(' ')}`)
  return out.join('\n')
}

export const EXIT = { ACCEPT: 0, REVERT: 1, INVALID: 3, INCONCLUSIVE: 4 }

// ---------- machine state ----------

function nodeProcs() {
  try {
    if (process.platform === 'win32') {
      const out = execSync('tasklist /FI "IMAGENAME eq node.exe" /FO CSV /NH', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      const rows = out.split(/\r?\n/).filter((l) => l.toLowerCase().startsWith('"node.exe"'))
      const mb = rows.reduce((t, l) => t + (parseInt(l.split('","')[4].replace(/[^\d]/g, ''), 10) || 0) / 1024, 0)
      return { count: rows.length, mb: Math.round(mb) }
    }
    // POSIX path: not verified on Linux or macOS in v0.1.
    const out = execSync('ps -A -o rss=,comm=', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const rows = out.split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p[1] && path.basename(p[1]) === 'node')
    return { count: rows.length, mb: Math.round(rows.reduce((t, p) => t + Number(p[0]) / 1024, 0)) }
  } catch {
    return { count: -1, mb: -1 }
  }
}
const snap = () => os.cpus().map((c) => c.times).reduce((a, t) => ({ idle: a.idle + t.idle, total: a.total + t.user + t.nice + t.sys + t.idle + t.irq }), { idle: 0, total: 0 })
async function cpuLoad(ms = 1000) {
  const a = snap()
  await new Promise((r) => setTimeout(r, ms))
  const b = snap()
  return Math.round((1 - (b.idle - a.idle) / (b.total - a.total)) * 100)
}

// ---------- CLI ----------

async function runCell(args) {
  const opt = (name, def) => {
    const i = args.indexOf(name)
    return i < 0 ? def : args.splice(i, 2)[1]
  }
  const out = opt('--out', 'vitest-speed')
  const cwd = opt('--cwd', process.cwd())
  const maxNode = Number(opt('--max-node', 12))
  const maxCpu = Number(opt('--max-cpu', 40))
  const allow = args.includes('--allow-load')
  const [label, command, runsArg] = args.filter((a) => a !== '--allow-load')
  if (!label || !command || /^--/.test(label)) {
    console.error(USAGE)
    process.exit(2)
  }
  mkdirSync(out, { recursive: true })
  const file = path.join(out, `${label}.json`)
  const cell = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { label, command, runs: [] }
  if (cell.command !== command) {
    console.error(`${file} was recorded with another command:\n  ${cell.command}\nUse another label for another command.`)
    process.exit(2)
  }
  for (let i = 0; i < Number(runsArg ?? 1); i++) {
    const before = nodeProcs()
    const cpuBefore = await cpuLoad()
    const underLoad = before.count > maxNode || cpuBefore > maxCpu
    if (underLoad && !allow) {
      console.error(`busy (node ${before.count}, cpu ${cpuBefore} %): pass --allow-load to run it labelled "underLoad"`)
      process.exit(3)
    }
    const t0 = Date.now()
    let log = ''
    let peakMb = before.mb
    const child = spawn(command, { cwd, shell: true, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    child.stdout.on('data', (d) => (log += d))
    child.stderr.on('data', (d) => (log += d))
    const timer = setInterval(() => {
      peakMb = Math.max(peakMb, nodeProcs().mb)
    }, 10_000)
    const code = await new Promise((res) => child.on('close', res))
    clearInterval(timer)
    const wallS = (Date.now() - t0) / 1000
    const logFile = path.join(out, `${label}-run${cell.runs.length + 1}.log`)
    writeFileSync(logFile, stripAnsi(log))
    // peakNodeMemMbAllProcesses is the peak SUM over every node process on the machine, other agents included: an order of magnitude only.
    const run = { at: new Date(t0).toISOString(), wallS, exitCode: code, nodeBefore: before.count, cpuBeforePct: cpuBefore, underLoad, peakNodeMemMbAllProcesses: peakMb, logFile, ...parseSummary(log) }
    cell.runs.push(run)
    writeFileSync(file, JSON.stringify(cell, null, 2))
    const bad = runProblems(run)
    console.log(`${label} run ${cell.runs.length}: ${wallS.toFixed(1)} s exit ${code} tests ${run.tests.passed}p/${run.tests.failed}f/${run.tests.skipped}s of ${run.tests.total} node ${before.count} cpu ${cpuBefore} %${underLoad ? ' UNDER LOAD' : ''}${bad.length ? '  PROBLEMS: ' + bad.join('; ') : ''}`)
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h') || args.length === 0) {
    console.log(USAGE)
    return
  }
  if (args[0] === '--compare') {
    const rest = args.slice(1)
    const th = rest.indexOf('--threshold')
    const threshold = th >= 0 ? Number(rest.splice(th, 2)[1]) : THRESHOLD
    const files = rest.filter((a) => !a.startsWith('--'))
    if (files.length !== 2) {
      console.error(USAGE)
      process.exit(2)
    }
    const [A, B] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')))
    const res = compareCells(A, B, { allowLoad: rest.includes('--allow-load'), threshold })
    console.log(rest.includes('--json') ? JSON.stringify(res, null, 2) : formatCompare(res))
    process.exit(EXIT[res.verdict])
  }
  await runCell(args)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main()
