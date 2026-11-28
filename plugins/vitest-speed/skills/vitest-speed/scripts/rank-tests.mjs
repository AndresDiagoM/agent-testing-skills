#!/usr/bin/env node
// rank-tests.mjs: a SCREEN for a Vitest package. It ranks test files by time and rules files OUT for lever C (waiting)
// and lever A (render tests that loop over inputs). It never proves that a lever pays: a file that passes the screen
// still needs `timer-audit.mjs` (timers FIRED versus created, per test) before anyone changes anything.
// Read-only. Plain ESM, Node 20+, no dependencies, no network.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const USAGE = `rank-tests.mjs: screen a Vitest package for lever C (waiting) and lever A (render tests over a table).

Usage: node rank-tests.mjs <package dir> [--top N] [--depth N] [--min-ms N] [--max-ms N] [--report file.json] [--json]

  <package dir>   folder with the vitest config; reads node_modules/.vite/vitest/*/results.json (run the suite once first)
  --report FILE   use a Vitest JSON report (--reporter=json --outputFile.json=FILE) instead: adds ran-test counts and the median test
  --top N         rows to print (default 25)
  --depth N       how many import levels to follow from each test file (default 4, max 8)
  --min-ms N      smallest delay that counts as waiting (default 100)
  --max-ms N      largest delay that counts as a debounce-like wait; longer ones are timeouts (default 2000)
  --json          print everything as JSON

Reading the output: C and A are a SCREEN. "." means ruled out by static reading. "C" or "A" means "check it", not "it pays".
Confirm every C with timer-audit.mjs before touching the file. It only reads; it never edits.`

// ---------- source scanning (pure functions, unit-tested) ----------

/**
 * Blank out comments and the CONTENT of string, template and regex literals, keeping the delimiters, the length and
 * every newline, so offsets stay valid. Quotes cannot span lines (a lone apostrophe in JSX text must not swallow code).
 * @param {string} src
 */
export function stripNonCode(src) {
  const out = src.split('')
  const n = src.length
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' '
  }
  let i = 0
  let prevSig = '' // previous significant character (for regex detection)
  let prevWord = ''
  const REGEX_AFTER = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '~', '^'])
  while (i < n) {
    const c = src[i]
    const d = src[i + 1]
    if (c === '/' && d === '/') {
      const e = src.indexOf('\n', i)
      const end = e < 0 ? n : e
      blank(i, end)
      i = end
      continue
    }
    if (c === '/' && d === '*') {
      const e = src.indexOf('*/', i + 2)
      const end = e < 0 ? n : e + 2
      blank(i, end)
      i = end
      continue
    }
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < n && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') j++
        j++
      }
      if (src[j] === c) {
        blank(i + 1, j)
        i = j + 1
        prevSig = c
        prevWord = ''
      } else {
        i++ // unterminated on this line: it was an apostrophe in JSX text, not a string
      }
      continue
    }
    if (c === '`') {
      let j = i + 1
      let depth = 0
      while (j < n) {
        if (src[j] === '\\') {
          j += 2
          continue
        }
        if (depth === 0 && src[j] === '`') break
        if (src[j] === '$' && src[j + 1] === '{') depth++
        else if (src[j] === '}' && depth > 0) depth--
        j++
      }
      blank(i + 1, Math.min(j, n))
      i = j + 1
      prevSig = '`'
      prevWord = ''
      continue
    }
    if (c === '/' && (REGEX_AFTER.has(prevSig) || /^(?:return|typeof|case|in|of|void|delete|throw|yield|await)$/.test(prevWord))) {
      let j = i + 1
      let inClass = false
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') j++
        else if (src[j] === '[') inClass = true
        else if (src[j] === ']') inClass = false
        else if (src[j] === '/' && !inClass) break
        j++
      }
      if (src[j] === '/') {
        blank(i + 1, j)
        i = j + 1
        prevSig = '/'
        prevWord = ''
        continue
      }
    }
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (/[A-Za-z0-9_$]/.test(c)) {
      let j = i
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++
      prevWord = src.slice(i, j)
      prevSig = src[j - 1]
      i = j
      continue
    }
    prevSig = c
    prevWord = ''
    i++
  }
  return out.join('')
}

/**
 * Find calls `name(...)` in stripped code and return their top-level arguments as raw text. Balanced brackets, so a
 * multi-line callback body (`setTimeout(async () => { a; b }, 220)`) is read whole.
 * @param {string} code stripped code
 * @param {RegExp} nameRe regex matching the callee; a call is the callee followed by optional spaces and "("
 * @returns {{ name: string, start: number, end: number, args: string[] }[]}
 */
export function scanCalls(code, nameRe) {
  const calls = []
  const re = new RegExp(nameRe.source + '\\s*\\(', nameRe.flags.includes('g') ? nameRe.flags : nameRe.flags + 'g')
  let m
  while ((m = re.exec(code))) {
    const open = m.index + m[0].length - 1
    const args = []
    let depth = 0
    let from = open + 1
    let j = open
    for (; j < code.length; j++) {
      const ch = code[j]
      if (ch === '(' || ch === '[' || ch === '{') depth++
      else if (ch === ')' || ch === ']' || ch === '}') {
        depth--
        if (depth === 0) {
          args.push(code.slice(from, j))
          break
        }
      } else if (ch === ',' && depth === 1) {
        args.push(code.slice(from, j))
        from = j + 1
      }
    }
    if (depth !== 0) continue // unbalanced: skip
    calls.push({ name: m[0].replace(/\s*\($/, '').trim(), start: m.index, end: j + 1, args: args.map((a) => a.trim()).filter((a) => a !== '') })
  }
  return calls
}

/** `const NAME = 250`, `export const NAME = 250 as const`. @param {string} code stripped code */
export function findConstants(code) {
  const map = new Map()
  for (const m of code.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*[\w<>[\]| ]+)?=\s*(\d[\d_]*)(?:\s+as\s+const)?\s*(?=[;,\n)]|$)/g))
    map.set(m[1], Number(m[2].replaceAll('_', '')))
  return map
}

/** Resolve a delay argument to milliseconds: a literal, `a * b`, or a known constant. Otherwise null. */
export function resolveDelay(arg, constants) {
  if (arg === undefined) return null
  const a = arg.trim()
  const lit = a.match(/^(\d[\d_]*)(?:\s*\*\s*(\d[\d_]*))?$/)
  if (lit) return Number(lit[1].replaceAll('_', '')) * (lit[2] ? Number(lit[2]) : 1)
  if (/^[A-Za-z_$][\w$]*$/.test(a) && constants.has(a)) return constants.get(a)
  return null
}

/**
 * Timers in component or helper code: setTimeout, setInterval, debounce/throttle helpers and useDebounce-like hooks.
 * The delay is the LAST top-level argument.
 * @param {string} code stripped code
 * @param {Map<string, number>} constants
 */
export function findTimers(code, constants = new Map()) {
  const calls = scanCalls(code, /\b(?:setTimeout|setInterval|[dD]ebounce\w*|[tT]hrottle\w*|use[dD]ebounce\w*)/g)
  const out = []
  for (const c of calls) {
    if (c.args.length < 2) continue
    // `function debounce(fn, ms) {` is a declaration, not a call.
    if (/function\s*\*?\s*$/.test(code.slice(Math.max(0, c.start - 12), c.start))) continue
    const kind = /^set(?:Timeout|Interval)$/.test(c.name) ? c.name : /throttle/i.test(c.name) ? 'throttle' : 'debounce'
    out.push({ kind, ms: resolveDelay(c.args[c.args.length - 1], constants), arg: c.args[c.args.length - 1] })
  }
  return out
}

/**
 * Helpers like `const pause = (ms) => new Promise((r) => setTimeout(r, ms))` or `function sleep(ms) { ... setTimeout(.., ms) }`,
 * plus the usual names (pause, sleep, delay, wait, settle, tick, nap) when they are called with a number.
 * @param {string} code stripped code
 */
export function findPauseHelpers(code) {
  const found = new Set()
  const arrow = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)\s*(?::[^)=]+)?\)?\s*(?::[^=]+)?=>/g
  let m
  while ((m = arrow.exec(code))) {
    const body = code.slice(m.index + m[0].length, m.index + m[0].length + 300)
    const stop = body.search(/\n\s*(?:const|let|var|function|export|describe|it|test)\b/)
    const head = stop < 0 ? body : body.slice(0, stop)
    if (new RegExp('setTimeout\\s*\\([^,]+,\\s*' + m[2] + '\\b').test(head)) found.add(m[1])
  }
  const fn = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(\s*([A-Za-z_$][\w$]*)/g
  while ((m = fn.exec(code))) {
    const head = code.slice(m.index, m.index + 300)
    if (new RegExp('setTimeout\\s*\\([^,]+,\\s*' + m[2] + '\\b').test(head)) found.add(m[1])
  }
  for (const n of ['pause', 'sleep', 'delay', 'wait', 'settle', 'tick', 'nap']) if (new RegExp('\\b' + n + '\\s*\\(\\s*\\d').test(code)) found.add(n)
  return found
}

/**
 * Fixed pauses in a TEST file: every setTimeout(.., N) and every helper call pause(N). All of them are returned, small
 * ones included; the caller applies a threshold. A pause whose delay is not a literal has ms null.
 * @param {string} code stripped code
 */
export function findPauses(code, constants = new Map()) {
  const out = []
  for (const t of findTimers(code, constants)) if (t.kind === 'setTimeout') out.push({ via: 'setTimeout', ms: t.ms })
  const helpers = findPauseHelpers(code)
  if (helpers.size) {
    const re = new RegExp('\\b(?:' + [...helpers].join('|') + ')', 'g')
    for (const c of scanCalls(code, re)) {
      if (/\b(?:const|let|var|function)\s+$/.test(code.slice(Math.max(0, c.start - 10), c.start))) continue
      if (c.args.length === 0) continue
      out.push({ via: c.name, ms: resolveDelay(c.args[0], constants) })
    }
  }
  // The helper itself calls setTimeout(r, ms) with a non-literal delay: that is the definition, not a pause.
  return out.filter((p) => !(p.via === 'setTimeout' && p.ms === null))
}

/** Static test count. Skipped and todo tests are counted apart. `it.each(table)` counts once (rows are only known at run time). */
export function countTests(code) {
  let tests = 0
  let skipped = 0
  for (const m of code.matchAll(/\b(?:it|test)((?:\.\w+)*)\s*\(/g)) {
    if (/\.(?:skip|todo)\b/.test(m[1])) skipped++
    else tests++
  }
  return { tests, skipped }
}

export function countWaits(code) {
  const count = (re) => (code.match(re) ?? []).length
  return { waitFor: count(/\bwaitFor\s*\(/g), findBy: count(/\bfind(?:All)?By\w+\s*\(/g) }
}

/** Index just after the bracket that closes the one at `open`, or -1. */
function skipBalanced(code, open) {
  let depth = 0
  for (let j = open; j < code.length; j++) {
    const ch = code[j]
    if (ch === '(' || ch === '[' || ch === '{') depth++
    else if (ch === ')' || ch === ']' || ch === '}') {
      depth--
      if (depth === 0) return j + 1
    }
  }
  return -1
}

/** Names of functions in this file whose block body calls render(): `function submitWith(v) { render(...) }`, `const setup = () => { render(...) }`. */
export function findRenderHelpers(code) {
  const names = new Set()
  const heads = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\s*)?\(/g
  let m
  while ((m = heads.exec(code))) {
    const params = code.indexOf('(', m.index + m[0].length - 1)
    const afterParams = skipBalanced(code, params)
    if (afterParams < 0) continue
    const brace = code.slice(afterParams, afterParams + 80).search(/\{/)
    if (brace < 0 || /;/.test(code.slice(afterParams, afterParams + brace))) continue
    const end = skipBalanced(code, afterParams + brace)
    if (end > 0 && /\brender\s*\(/.test(code.slice(afterParams + brace, end))) names.add(m[1] ?? m[2])
  }
  return names
}

/** Number of `render(` calls, and of loops or `.each` tables whose body renders (directly or through a helper of this file). @param {string} code stripped code */
export function countRenders(code) {
  const renders = (code.match(/\brender\s*\(/g) ?? []).length
  let loopRenders = 0
  const helperNames = [...findRenderHelpers(code)].map((h) => h.replaceAll('$', '\\$'))
  const body = new RegExp('\\b(?:render(?:[A-Z]\\w*)?' + helperNames.map((h) => '|' + h).join('') + ')\\s*\\(')
  for (const m of code.matchAll(/\b(?:for|while)\s*\(/g)) {
    const afterHead = skipBalanced(code, code.indexOf('(', m.index))
    if (afterHead < 0) continue
    let k = afterHead
    while (/\s/.test(code[k] ?? '')) k++
    const bodyEnd = code[k] === '{' ? skipBalanced(code, k) : code.indexOf(';', k) + 1
    if (bodyEnd > k && body.test(code.slice(k, bodyEnd))) loopRenders++
  }
  for (const c of scanCalls(code, /\.(?:forEach|map|flatMap)/g)) if (body.test(code.slice(c.start, c.end))) loopRenders++
  // it.each(table)(name, fn)  and  it.each`table`(name, fn)
  for (const m of code.matchAll(/\b(?:it|test)\.each\b/g)) {
    let k = m.index + m[0].length
    while (/\s/.test(code[k] ?? '')) k++
    let after
    if (code[k] === '(') after = skipBalanced(code, k)
    else if (code[k] === '`') after = code.indexOf('`', k + 1) + 1
    else continue
    if (after <= 0) continue
    while (/\s/.test(code[after] ?? '')) after++
    if (code[after] !== '(') continue
    const end = skipBalanced(code, after)
    if (end > 0 && body.test(code.slice(after, end))) loopRenders++
  }
  return { renders, loopRenders }
}

// ---------- import graph ----------

/** Module specifiers of a file: static imports, re-exports, dynamic import() and vi.mock(). Comments are removed first. */
export function moduleSpecifiers(rawSrc) {
  const out = []
  const src = rawSrc.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
  for (const m of src.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g)) out.push({ spec: m[1], mocked: false })
  for (const m of src.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)) out.push({ spec: m[1], mocked: false })
  for (const m of src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push({ spec: m[1], mocked: false })
  for (const m of src.matchAll(/\bvi\.(?:mock|doMock)\s*\(\s*['"]([^'"]+)['"]/g)) out.push({ spec: m[1], mocked: true })
  return out
}

const EXTS = ['', '.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs', '/index.tsx', '/index.ts', '/index.jsx', '/index.js']

/** Read tsconfig `compilerOptions.paths` and `baseUrl` (comments and trailing commas allowed). `extends` is not followed. */
export function readPathAliases(pkg) {
  const file = path.join(pkg, 'tsconfig.json')
  try {
    const text = fs.readFileSync(file, 'utf8')
    const json = JSON.parse(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1').replace(/,(\s*[}\]])/g, '$1'))
    const co = json.compilerOptions ?? {}
    const baseDir = path.resolve(pkg, co.baseUrl ?? '.')
    const aliases = Object.entries(co.paths ?? {}).map(([k, v]) => {
      const star = k.indexOf('*')
      return { prefix: star < 0 ? k : k.slice(0, star), suffix: star < 0 ? '' : k.slice(star + 1), exact: star < 0, targets: v }
    })
    return { baseDir, aliases }
  } catch {
    return { baseDir: pkg, aliases: [] }
  }
}

function candidateBases(spec, fromFile, pkg, alias) {
  if (spec.startsWith('.')) return [path.resolve(path.dirname(fromFile), spec)]
  for (const a of alias.aliases) {
    const hit = a.exact ? spec === a.prefix : spec.startsWith(a.prefix) && spec.endsWith(a.suffix) && spec.length >= a.prefix.length + a.suffix.length
    if (!hit) continue
    const mid = a.exact ? '' : spec.slice(a.prefix.length, spec.length - a.suffix.length)
    return a.targets.map((t) => path.resolve(alias.baseDir, t.replace('*', mid)))
  }
  if (spec.startsWith('@/')) return [path.join(pkg, spec.slice(2)), path.join(pkg, 'src', spec.slice(2))]
  return []
}

/** @returns {string|null} absolute path of the source file for a specifier, or null (a package, or not found). */
export function resolveSpec(spec, fromFile, pkg, alias) {
  for (const base of candidateBases(spec, fromFile, pkg, alias)) {
    const noJs = base.replace(/\.(?:js|jsx|mjs)$/, '') // TypeScript ESM writes ./x.js for ./x.ts
    for (const b of base === noJs ? [base] : [base, noJs]) {
      for (const ext of EXTS) {
        const f = b + ext
        try {
          if (fs.statSync(f).isFile()) return f
        } catch {
          /* try the next extension */
        }
      }
    }
  }
  return null
}

const isTestFile = (f) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(f)

/**
 * Breadth-first walk of the files a test imports, up to `depth` levels. Other test files and node_modules are not followed.
 * @returns {{ file: string, depth: number, mocked: boolean }[]}
 */
export function followImports(testFile, pkg, { depth = 4, maxFiles = 80 } = {}) {
  const alias = readPathAliases(pkg)
  const seen = new Map()
  let frontier = [{ file: testFile, mocked: false }]
  for (let level = 1; level <= depth && frontier.length; level++) {
    const next = []
    for (const { file, mocked: viaMock } of frontier) {
      let src
      try {
        src = fs.readFileSync(file, 'utf8')
      } catch {
        continue
      }
      for (const { spec, mocked } of moduleSpecifiers(src)) {
        const f = resolveSpec(spec, file, pkg, alias)
        if (!f || f === testFile || seen.has(f) || isTestFile(f) || f.split(path.sep).includes('node_modules')) continue
        if (seen.size >= maxFiles) return [...seen.values()]
        const rec = { file: f, depth: level, mocked: mocked || viaMock }
        seen.set(f, rec)
        next.push({ file: f, mocked: rec.mocked })
      }
    }
    frontier = next
  }
  return [...seen.values()]
}

// ---------- per file analysis ----------

export function analyseFile(testFile, pkg, opts) {
  const { depth, minMs, maxMs } = opts
  const raw = fs.readFileSync(testFile, 'utf8')
  const code = stripNonCode(raw)
  const sources = followImports(testFile, pkg, { depth })
  const stripped = new Map(sources.map((s) => [s.file, stripNonCode(fs.readFileSync(s.file, 'utf8'))]))
  const constants = findConstants(code)
  for (const c of stripped.values()) for (const [k, v] of findConstants(c)) constants.set(k, v)

  const pauses = findPauses(code, constants)
  const longPauses = pauses.filter((p) => p.ms !== null && p.ms >= minMs)
  const timers = []
  for (const s of sources) {
    for (const t of findTimers(stripped.get(s.file), constants)) {
      if (t.ms === null || t.ms < minMs) continue
      // The delay is a named constant that the test file also names inside a vi.mock factory: probably shortened there.
      const overridden = /^[A-Za-z_$][\w$]*$/.test(t.arg) && /\bvi\.mock\s*\(/.test(code) && new RegExp('\\b' + t.arg.replaceAll('$', '\\$') + '\\s*:').test(code)
      timers.push({ ms: t.ms, kind: t.kind, file: path.relative(pkg, s.file).replaceAll('\\', '/'), depth: s.depth, mocked: s.mocked, overridden, debounceLike: t.ms <= maxMs })
    }
  }
  const debounceTimers = timers.filter((t) => t.debounceLike)
  const { tests, skipped } = countTests(code)
  const { waitFor, findBy } = countWaits(code)
  const { renders, loopRenders } = countRenders(code)
  const waits = waitFor + findBy
  return {
    env: /@vitest-environment\s+(\S+)/.exec(raw)?.[1] ?? 'default',
    tests,
    skipped,
    renders,
    loopRenders,
    waits,
    waitsPerTest: tests ? +(waits / tests).toFixed(1) : 0,
    pauseCount: pauses.length,
    longPauseCount: longPauses.length,
    longPauseMs: longPauses.reduce((a, p) => a + p.ms, 0),
    unknownPauses: pauses.filter((p) => p.ms === null).length,
    fakeTimers: /\buseFakeTimers\b/.test(code),
    mocks: (code.match(/\bvi\.mock\s*\(/g) ?? []).length,
    followed: sources.length,
    timers,
    maxDebounceMs: debounceTimers.reduce((a, t) => Math.max(a, t.ms), 0),
    // The screen can only RULE OUT. Nothing reachable to wait on (no pause and no timer of min-ms or more) means lever C cannot pay.
    // A timer in a vi.mock-ed module may be replaced: it stays "check" (marked "m").
    leverC: longPauses.length > 0 || debounceTimers.length > 0,
    leverA: loopRenders > 0,
  }
}

// ---------- results ----------

function findResults(dir) {
  const root = path.join(dir, 'node_modules', '.vite', 'vitest')
  if (!fs.existsSync(root)) return null
  let best = null
  for (const d of fs.readdirSync(root)) {
    const f = path.join(root, d, 'results.json')
    if (fs.existsSync(f) && (!best || fs.statSync(f).mtimeMs > fs.statSync(best).mtimeMs)) best = f
  }
  return best
}

/** { source, byFile: rel path -> { ms, ranTests?, medianTestMs? } } from the Vitest cache (results.json) or a JSON reporter file. */
export function loadDurations(pkg, reportFile) {
  const byFile = new Map()
  if (reportFile) {
    const rep = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
    for (const f of rep.testResults ?? []) {
      const rel = path.relative(pkg, f.name).replaceAll('\\', '/')
      const ds = (f.assertionResults ?? []).map((a) => a.duration ?? 0).sort((a, b) => a - b)
      const ms = f.endTime != null && f.startTime != null ? f.endTime - f.startTime : ds.reduce((a, b) => a + b, 0)
      byFile.set(rel, { ms, ranTests: ds.length, medianTestMs: ds.length ? Math.round(ds[ds.length >> 1]) : 0 })
    }
    return { source: reportFile, byFile }
  }
  const file = findResults(pkg)
  if (!file) return { source: null, byFile }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')).results
  const entries = Array.isArray(raw) ? raw : Object.entries(raw)
  for (const [key, val] of entries) {
    const rel = key.replace(/^[^:]*:/, '')
    if (!byFile.has(rel) || byFile.get(rel).ms < val.duration) byFile.set(rel, { ms: val.duration }) // one entry per project: keep the slowest
  }
  return { source: file, byFile }
}

export function rank(pkg, opts) {
  const { source, byFile } = loadDurations(pkg, opts.report)
  if (!source) return { error: `No Vitest results.json under ${pkg}/node_modules/.vite/vitest. Run the suite once first, or pass --report.` }
  const rows = []
  let total = 0
  for (const [rel, d] of byFile) {
    const file = path.join(pkg, rel)
    if (!fs.existsSync(file)) continue // stale cache entry
    total += d.ms
    rows.push({ file: rel, ms: d.ms, seconds: +(d.ms / 1000).toFixed(1), ranTests: d.ranTests, medianTestMs: d.medianTestMs, ...analyseFile(file, pkg, opts) })
  }
  rows.sort((a, b) => b.seconds - a.seconds)
  for (const r of rows) r.share = +((100 * r.ms) / total).toFixed(1)
  return { package: pkg, source, totalSeconds: +(total / 1000).toFixed(1), files: rows }
}

export function parseArgs(argv) {
  const o = { top: 25, depth: 4, minMs: 100, maxMs: 2000, json: false, report: null, help: false, pkg: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const val = () => {
      const v = argv[++i]
      if (v === undefined) throw new Error(`${a} needs a value`)
      return v
    }
    if (a === '--json') o.json = true
    else if (a === '--help' || a === '-h') o.help = true
    else if (a === '--top') o.top = Number(val())
    else if (a === '--depth') o.depth = Math.min(8, Math.max(1, Number(val())))
    else if (a === '--min-ms') o.minMs = Number(val())
    else if (a === '--max-ms') o.maxMs = Number(val())
    else if (a === '--report') o.report = path.resolve(val())
    else if (a.startsWith('--')) throw new Error(`unknown argument ${a}`)
    else o.pkg = path.resolve(a)
  }
  if (!o.pkg) o.pkg = path.resolve('.')
  return o
}

function main() {
  let o
  try {
    o = parseArgs(process.argv.slice(2))
  } catch (e) {
    console.error(`error: ${e.message}\n\n${USAGE}`)
    process.exit(2)
  }
  if (o.help) {
    console.log(USAGE)
    return
  }
  const res = rank(o.pkg, o)
  if (res.error) {
    console.error(res.error)
    process.exit(2)
  }
  if (o.json) {
    console.log(JSON.stringify(res, null, 2))
    return
  }
  const { files } = res
  console.log(`package: ${res.package}\ntimes from: ${res.source}\nfiles: ${files.length}  total file time: ${res.totalSeconds.toFixed(0)} s (under load these are inflated: trust the shares)\n`)
  console.log('  sec  share  tests waits w/test  pauses>=min(s)  timers>=min(ms@depth)       C A F  file')
  for (const r of files.slice(0, o.top)) {
    const tm = r.timers.filter((t) => t.debounceLike)
    const timerText = tm.length ? [...new Set(tm.map((t) => `${t.ms}@${t.depth}${t.mocked ? 'm' : ''}${t.overridden ? 'o' : ''}`))].slice(0, 3).join(' ') : '-'
    console.log(
      `${String(r.seconds).padStart(5)} ${String(r.share).padStart(5)}% ${String(r.tests).padStart(5)} ${String(r.waits).padStart(5)} ${String(r.waitsPerTest).padStart(6)} ${(r.longPauseCount + '(' + (r.longPauseMs / 1000).toFixed(1) + ')').padStart(14)}  ${timerText.padEnd(26)} ${r.leverC ? 'C' : '.'} ${r.leverA ? 'A' : '.'} ${r.fakeTimers ? 'F' : '.'}  ${r.file}`,
    )
  }
  const c = files.filter((r) => r.leverC)
  const a = files.filter((r) => r.leverA)
  console.log(`\nlever C: ${c.length} of ${files.length} files NOT ruled out (${c.reduce((s, r) => s + r.share, 0).toFixed(0)} % of file time); the rest has nothing to wait on.`)
  console.log(`lever A: ${a.length} of ${files.length} files have a render test inside a loop or table (${a.reduce((s, r) => s + r.share, 0).toFixed(0)} % of file time).`)
  console.log('This is a screen: "C" and "A" mean check it, not that it pays. A timer in the source is not a timer that FIRES in a test.')
  console.log('Next for every C you care about: node timer-audit.mjs run <test file> (timers fired versus created, per test).')
  console.log('Legend: timers = delays >= min-ms in the imported code, <ms>@<import depth> ("m" = the module is vi.mock-ed, "o" = the delay constant is named in a vi.mock factory of the test, so probably shortened there); F = fake timers used somewhere.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main()
