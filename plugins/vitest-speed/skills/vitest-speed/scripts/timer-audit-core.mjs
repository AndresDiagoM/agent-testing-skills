// timer-audit-core.mjs: the pure parts of timer-audit (no Vitest import, so it is unit-tested with plain node:test).
//   createAuditor(): wraps setTimeout / clearTimeout / setInterval / clearInterval of a target object and counts, per test and per
//                    delay, timers CREATED, FIRED and CLEARED before firing.
//   aggregate():     turns the per-test counts plus per-test durations into the numbers a lever C decision needs.
// Why fired versus created: a debounce timer is created on every keystroke or render and most are cleared before they fire.
// Counting created timers over-states the waiting (211 created, 27 fired in the Nuevo file of the evidence).

const bucket = () => ({ created: {}, fired: {}, cleared: {} })
const inc = (m, k) => {
  m[k] = (m[k] ?? 0) + 1
}

export function createAuditor() {
  const tests = new Map()
  const outside = bucket()
  let current = null
  const restores = []

  function begin(name) {
    if (!tests.has(name)) tests.set(name, bucket())
    current = tests.get(name)
  }
  function end() {
    current = null
  }

  /** Patch `target` (globalThis, or a window object). Returns a function that restores the originals. */
  function install(target) {
    const orig = { setTimeout: target.setTimeout, clearTimeout: target.clearTimeout, setInterval: target.setInterval, clearInterval: target.clearInterval }
    const live = new Map() // handle -> { bucket, key, state }

    target.setTimeout = function patchedSetTimeout(fn, delay, ...rest) {
      const b = current ?? outside
      const key = String(Number(delay) > 0 ? Math.floor(Number(delay)) : 0)
      inc(b.created, key)
      if (typeof fn !== 'function') return orig.setTimeout.call(this, fn, delay, ...rest)
      const rec = { bucket: b, key, state: 'pending' }
      const handle = orig.setTimeout.call(
        this,
        function auditedTimer(...args) {
          if (rec.state === 'pending') {
            rec.state = 'fired'
            inc(b.fired, key)
          }
          live.delete(handle)
          return fn.apply(this, args)
        },
        delay,
        ...rest,
      )
      live.set(handle, rec)
      return handle
    }
    target.clearTimeout = function patchedClearTimeout(handle) {
      const rec = live.get(handle)
      if (rec && rec.state === 'pending') {
        rec.state = 'cleared'
        inc(rec.bucket.cleared, rec.key)
        live.delete(handle)
      }
      return orig.clearTimeout.call(this, handle)
    }
    // Intervals: the key ends with "i". Each tick counts as a firing; the interval itself is one creation.
    target.setInterval = function patchedSetInterval(fn, delay, ...rest) {
      const b = current ?? outside
      const key = (Number(delay) > 0 ? Math.floor(Number(delay)) : 0) + 'i'
      inc(b.created, key)
      if (typeof fn !== 'function') return orig.setInterval.call(this, fn, delay, ...rest)
      const handle = orig.setInterval.call(
        this,
        function auditedInterval(...args) {
          inc(b.fired, key)
          return fn.apply(this, args)
        },
        delay,
        ...rest,
      )
      live.set(handle, { bucket: b, key, state: 'interval' })
      return handle
    }
    target.clearInterval = function patchedClearInterval(handle) {
      const rec = live.get(handle)
      if (rec && rec.state === 'interval') {
        inc(rec.bucket.cleared, rec.key)
        live.delete(handle)
      }
      return orig.clearInterval.call(this, handle)
    }
    const restore = () => Object.assign(target, orig)
    restores.push(restore)
    return restore
  }

  function snapshot() {
    return { tests: [...tests].map(([name, b]) => ({ name, ...b })), outside }
  }
  function restoreAll() {
    for (const r of restores.splice(0)) r()
  }
  return { begin, end, install, snapshot, restoreAll }
}

/**
 * @param {{ file: string, tests: { name: string, created: Record<string, number>, fired: Record<string, number>, cleared: Record<string, number> }[], outside?: object }[]} files
 * @param {Map<string, number>|Record<string, number>} durations test full name -> milliseconds (from the JSON reporter)
 * @param {{ minMs?: number }} opts timers shorter than minMs are reported apart (React and UI libraries use many 0 ms timers)
 */
export function aggregate(files, durations, { minMs = 50 } = {}) {
  const dur = durations instanceof Map ? durations : new Map(Object.entries(durations ?? {}))
  const delays = new Map()
  const row = (k) => {
    if (!delays.has(k)) delays.set(k, { key: k, ms: parseInt(k, 10), interval: k.endsWith('i'), created: 0, fired: 0, cleared: 0, testsFired: 0 })
    return delays.get(k)
  }
  const perTest = []
  for (const f of files) {
    for (const t of f.tests) {
      let waitMs = 0
      for (const [k, n] of Object.entries(t.created)) row(k).created += n
      for (const [k, n] of Object.entries(t.cleared)) row(k).cleared += n
      for (const [k, n] of Object.entries(t.fired)) {
        const r = row(k)
        r.fired += n
        r.testsFired++
        if (!r.interval && r.ms >= minMs) waitMs += n * r.ms
      }
      perTest.push({ file: f.file, name: t.name, ms: dur.get(t.name) ?? null, waitMs })
    }
  }
  const rows = [...delays.values()].sort((a, b) => b.ms - a.ms)
  const known = perTest.filter((t) => t.ms !== null)
  // Timers of one test can overlap (a 250 ms debounce runs while a 400 ms pause runs), so the sum of fired x delay can pass the
  // test's own duration. Each test is capped at its duration: the bound can never exceed the time that was measured.
  const boundMs = known.reduce((a, t) => a + Math.min(t.waitMs, t.ms), 0)
  const sumMs = known.reduce((a, t) => a + t.ms, 0)
  const touching = known.filter((t) => t.waitMs > 0)
  const others = known.filter((t) => t.waitMs === 0)
  return {
    minMs,
    tests: perTest.length,
    testsWithDuration: known.length,
    sumMs,
    delays: rows,
    // Upper bound of the waiting lever C could remove: every fired timer of minMs or more on the critical path, strictly one after another.
    boundMs,
    boundShare: sumMs ? boundMs / sumMs : null,
    testsTouching: touching.length,
    touchingSumMs: touching.reduce((a, t) => a + t.ms, 0),
    otherTests: others.length,
    otherSumMs: others.reduce((a, t) => a + t.ms, 0),
    otherAvgMs: others.length ? others.reduce((a, t) => a + t.ms, 0) / others.length : 0,
    slowest: [...known].sort((a, b) => b.ms - a.ms).slice(0, 5),
    perTest,
  }
}

/** The 20 % bar of the evidence: below it the file is not worth a production change. Working bar from one project, not a law. */
export const BAR = 0.2

export function formatAudit(a, { file = '' } = {}) {
  const out = []
  out.push(`timer-audit ${file}: ${a.tests} tests${a.testsWithDuration ? `, sum of test durations ${(a.sumMs / 1000).toFixed(1)} s` : ' (no durations: pass the JSON report)'}`)
  out.push('')
  out.push('delay   created   fired  cleared  tests that fired')
  for (const r of a.delays) {
    const tag = r.interval ? ' (setInterval)' : r.ms < a.minMs ? ` (< ${a.minMs} ms: not counted)` : ''
    out.push(`${String(r.ms).padStart(5)}${r.interval ? 'i' : ' '} ${String(r.created).padStart(8)} ${String(r.fired).padStart(7)} ${String(r.cleared).padStart(8)}  ${String(r.testsFired).padStart(6)}${tag}`)
  }
  out.push('')
  if (a.sumMs) {
    out.push(`Upper bound of waiting that lever C could remove: ${(a.boundMs / 1000).toFixed(1)} s of ${(a.sumMs / 1000).toFixed(1)} s = ${(100 * a.boundShare).toFixed(1)} %`)
    out.push('  (fired timers of ' + a.minMs + ' ms or more, summed as if one after another and capped at the duration of each test; the real gain is lower: part of each timer overlaps other work)')
    out.push(`${a.testsTouching} of ${a.tests} tests fire such a timer (${(a.touchingSumMs / 1000).toFixed(1)} s); the other ${a.otherTests} sum ${(a.otherSumMs / 1000).toFixed(1)} s (avg ${a.otherAvgMs.toFixed(0)} ms) and have no timer to remove.`)
    out.push(a.boundShare < BAR ? `Below the ${BAR * 100} % bar: stop, lever C does not pay here. Say so and look at renders, queries and import cost.` : `At or above the ${BAR * 100} % bar: lever C is worth trying. Confirm with one change and a paired run.`)
  }
  return out.join('\n')
}
