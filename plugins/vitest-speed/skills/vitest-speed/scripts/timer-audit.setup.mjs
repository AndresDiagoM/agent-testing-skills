// timer-audit.setup.mjs: a Vitest setup file. timer-audit.mjs copies it, with timer-audit-core.mjs, into a temporary folder
// inside the project and removes both afterwards. It counts timers created, fired and cleared per test and appends one JSON
// line per test file to the path in TIMER_AUDIT_OUT. It changes no behaviour: the wrapped functions call the originals.
import { appendFileSync } from 'node:fs'
import { afterAll, afterEach, beforeEach } from 'vitest'
import { createAuditor } from './timer-audit-core.mjs'

const auditor = createAuditor()
auditor.install(globalThis)
// In a DOM environment `window` can be a different object from globalThis: patch it too, once.
if (typeof window !== 'undefined' && window !== globalThis && typeof window.setTimeout === 'function') auditor.install(window)

let filepath = ''
const fullName = (task) => {
  const names = []
  for (let t = task; t; t = t.suite) if (t.name && t !== t.file) names.unshift(t.name)
  return names.join(' ')
}
beforeEach((ctx) => {
  filepath = ctx.task.file?.filepath ?? filepath
  auditor.begin(fullName(ctx.task))
})
afterEach(() => auditor.end())
afterAll(() => {
  const out = process.env.TIMER_AUDIT_OUT
  if (out) appendFileSync(out, JSON.stringify({ file: filepath, ...auditor.snapshot() }) + '\n')
})
