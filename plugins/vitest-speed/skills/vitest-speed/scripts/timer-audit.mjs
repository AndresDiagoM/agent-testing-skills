#!/usr/bin/env node
// timer-audit.mjs: the INSTRUMENTED run that rank-tests.mjs cannot do. It runs ONE Vitest file once, counts the timers that
// were created, FIRED and cleared per test and per delay, and prints the upper bound of the waiting lever C could remove.
// It writes a temporary folder inside the project (a setup file and a wrapper config) and removes it afterwards.
// It changes no test and no source. Plain ESM, Node 20+, no dependencies, no network.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { aggregate, formatAudit } from './timer-audit-core.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

export const USAGE = `timer-audit.mjs: count timers created, FIRED and cleared per test, for one Vitest file.

Usage:
  node timer-audit.mjs run <test file> [--cwd dir] [--config file] [--min-ms N] [--vitest "<command>"] [--keep] [--json]
  node timer-audit.mjs report <audit.jsonl> [--durations report.json] [--min-ms N] [--json]

  run      runs the file once with --maxWorkers=1 and the JSON reporter, with a setup file added through a temporary wrapper
           config (written in <cwd>/.timer-audit-tmp-<pid>/, removed at the end unless --keep). The project's own config is
           imported as it is. If it uses test.projects, only projects with extends: true get the setup file.
  --cwd    the package folder (default: the current folder)
  --config the project's Vitest or Vite config (default: vitest.config.* or vite.config.* in --cwd)
  --min-ms timers shorter than this are listed but not counted as waiting (default 50: React and UI libraries use many 0 ms timers)
  --vitest the command that starts Vitest (default: node <cwd>/node_modules/vitest/vitest.mjs, found with Node resolution)
  report   re-aggregates a saved TIMER_AUDIT_OUT file (one JSON line per test file)

Fake timers: a test that calls vi.useFakeTimers() replaces the wrapped functions, so its timers are not counted (they cost no time).
Output: per delay, created / fired / cleared and the number of tests that fired one; the upper bound of waiting (fired x delay,
summed as if sequential) as a share of the sum of test durations; and how many tests touch a timer at all.`

const CONFIG_NAMES = ['vitest.config.ts', 'vitest.config.mts', 'vitest.config.js', 'vitest.config.mjs', 'vitest.config.cts', 'vitest.config.cjs', 'vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']

export const toPosix = (p) => p.split(path.sep).join('/')

/** Text of the wrapper config: the project's config merged with our setup file (ours first). Pure, unit-tested. */
export function wrapperConfig({ baseImport, setupFile }) {
  const lines = ["import { mergeConfig } from 'vitest/config'"]
  if (baseImport) lines.push(`import base from ${JSON.stringify(baseImport)}`)
  lines.push(`const extra = { test: { setupFiles: [${JSON.stringify(setupFile)}] } }`)
  if (!baseImport) lines.push('export default extra')
  else lines.push('export default typeof base === "function" ? async (env) => mergeConfig(extra, await base(env)) : mergeConfig(extra, await base)')
  return lines.join('\n') + '\n'
}

/** test full name -> duration (ms) from a Vitest JSON report. */
export function durationsFromReport(report) {
  const m = new Map()
  for (const f of report.testResults ?? []) for (const a of f.assertionResults ?? []) m.set(a.fullName ?? a.title, a.duration ?? 0)
  return m
}

export function readJsonl(text) {
  return text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))
}

function parseArgs(argv) {
  const o = { cmd: argv[0], cwd: process.cwd(), config: null, minMs: 50, vitest: null, keep: false, json: false, durations: null, target: null }
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i]
    const val = () => {
      const v = argv[++i]
      if (v === undefined) throw new Error(`${a} needs a value`)
      return v
    }
    if (a === '--cwd') o.cwd = path.resolve(val())
    else if (a === '--config') o.config = path.resolve(val())
    else if (a === '--min-ms') o.minMs = Number(val())
    else if (a === '--vitest') o.vitest = val()
    else if (a === '--durations') o.durations = path.resolve(val())
    else if (a === '--keep') o.keep = true
    else if (a === '--json') o.json = true
    else if (a.startsWith('--')) throw new Error(`unknown argument ${a}`)
    else o.target = a
  }
  return o
}

function vitestCommand(cwd, override) {
  if (override) return override
  try {
    const pkg = createRequire(path.join(cwd, 'noop.js')).resolve('vitest/package.json')
    return `node ${JSON.stringify(path.join(path.dirname(pkg), 'vitest.mjs'))}`
  } catch {
    throw new Error(`could not find vitest from ${cwd}. Pass --vitest "<command that starts vitest>" or run from the package folder.`)
  }
}

function run(o) {
  if (!o.target) throw new Error('run needs a test file')
  const testFile = path.relative(o.cwd, path.resolve(o.cwd, o.target))
  if (!existsSync(path.resolve(o.cwd, testFile))) throw new Error(`no such test file: ${testFile}`)
  const base = o.config ?? CONFIG_NAMES.map((n) => path.join(o.cwd, n)).find(existsSync) ?? null
  const tmp = path.join(o.cwd, `.timer-audit-tmp-${process.pid}`)
  mkdirSync(tmp, { recursive: true })
  try {
    for (const f of ['timer-audit-core.mjs', 'timer-audit.setup.mjs']) copyFileSync(path.join(HERE, f), path.join(tmp, f))
    const configFile = path.join(tmp, 'config.mjs')
    const rel = base ? toPosix(path.relative(tmp, base)) : null
    writeFileSync(configFile, wrapperConfig({ baseImport: rel && (rel.startsWith('.') ? rel : './' + rel), setupFile: toPosix(path.join(tmp, 'timer-audit.setup.mjs')) }))
    const out = path.join(tmp, 'audit.jsonl')
    const reportFile = path.join(tmp, 'report.json')
    const cmd = `${vitestCommand(o.cwd, o.vitest)} run ${JSON.stringify(toPosix(testFile))} --config ${JSON.stringify(configFile)} --root ${JSON.stringify(o.cwd)} --maxWorkers=1 --reporter=default --reporter=json --outputFile.json=${JSON.stringify(reportFile)}`
    const r = spawnSync(cmd, { cwd: o.cwd, shell: true, encoding: 'utf8', env: { ...process.env, TIMER_AUDIT_OUT: out, FORCE_COLOR: '0', NO_COLOR: '1' }, maxBuffer: 64 * 1024 * 1024 })
    const log = (r.stdout ?? '') + (r.stderr ?? '')
    if (!existsSync(out)) throw new Error(`the run produced no audit data (exit ${r.status}). Last output:\n${log.split('\n').slice(-25).join('\n')}`)
    const files = readJsonl(readFileSync(out, 'utf8'))
    const durations = existsSync(reportFile) ? durationsFromReport(JSON.parse(readFileSync(reportFile, 'utf8'))) : new Map()
    const keepOut = o.keep ? out : null
    return { files, durations, status: r.status, log, keepOut }
  } finally {
    if (!o.keep) rmSync(tmp, { recursive: true, force: true })
    else console.error(`kept ${tmp}`)
  }
}

function main() {
  const argv = process.argv.slice(2)
  if (!argv.length || argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE)
    return
  }
  let o
  try {
    o = parseArgs(argv)
    if (o.cmd === 'run') {
      const res = run(o)
      const a = aggregate(res.files, res.durations, { minMs: o.minMs })
      if (res.status !== 0) console.error(`warning: vitest exited with ${res.status}; durations and counts may be partial`)
      console.log(o.json ? JSON.stringify(a, null, 2) : formatAudit(a, { file: o.target }))
      return
    }
    if (o.cmd === 'report') {
      if (!o.target) throw new Error('report needs an audit.jsonl file')
      const files = readJsonl(readFileSync(o.target, 'utf8'))
      const durations = o.durations ? durationsFromReport(JSON.parse(readFileSync(o.durations, 'utf8'))) : new Map()
      const a = aggregate(files, durations, { minMs: o.minMs })
      console.log(o.json ? JSON.stringify(a, null, 2) : formatAudit(a, { file: o.target }))
      return
    }
    throw new Error(`unknown command "${o.cmd}"`)
  } catch (e) {
    console.error(`error: ${e.message}\n\n${USAGE}`)
    process.exit(2)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main()
