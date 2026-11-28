import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  analyseFile,
  countRenders,
  countTests,
  countWaits,
  findConstants,
  findPauses,
  findRenderHelpers,
  findTimers,
  followImports,
  moduleSpecifiers,
  rank,
  resolveDelay,
  scanCalls,
  stripNonCode,
} from '../rank-tests.mjs'

const code = (s) => stripNonCode(s)

test('stripNonCode keeps length and newlines, blanks comments and string content', () => {
  const src = "const a = 'setTimeout(x, 999)' // it('x')\n/* it('y') */ const b = `it('z') ${1}`\n"
  const out = code(src)
  assert.equal(out.length, src.length)
  assert.equal(out.split('\n').length, src.split('\n').length)
  assert.ok(!/999|it\(/.test(out))
  assert.ok(out.includes('const a ='))
})

test('stripNonCode: an apostrophe in JSX text does not swallow the next lines', () => {
  const src = "<p>Don't wait</p>\nsetTimeout(() => go(), 250)\n"
  assert.match(code(src), /setTimeout\(\(\) => go\(\), 250\)/)
})

test('stripNonCode: regex literals are blanked and division is not a regex', () => {
  assert.ok(!/setTimeout/.test(code('const r = /setTimeout\\(a, 300\\)/g\n')))
  assert.match(code('const half = total / 2; const t = x / 3\nsetTimeout(f, 400)\n'), /setTimeout\(f, 400\)/)
})

test('scanCalls reads a multi-line callback body whole and returns the top-level arguments', () => {
  const src = code(`
    const timer = setTimeout(async () => {
      setStatus('loading')
      const found = await search(query)
      if (stale) return
      setHits(found)
    }, 220)
  `)
  const [call] = scanCalls(src, /\bsetTimeout/g)
  assert.equal(call.args.length, 2)
  assert.equal(call.args[1], '220')
})

test('findTimers: multi-line body, constant from another module, hook form, declaration skipped', () => {
  const component = code(`
    export function useThing() {
      useEffect(() => {
        const timer = setTimeout(async () => { a(); b(); }, 220)
        const other = setTimeout(() => go(), CANDIDATES_DEBOUNCE_MS)
        return () => clearTimeout(timer)
      }, [])
      const v = useDebouncedValue(text, 300)
      const d = debounce(() => save(), 1_500)
    }
    function debounce(fn, ms) { return fn }
  `)
  const constants = new Map([['CANDIDATES_DEBOUNCE_MS', 250]])
  const found = findTimers(component, constants).map((t) => `${t.kind}:${t.ms}`)
  assert.deepEqual(found, ['setTimeout:220', 'setTimeout:250', 'debounce:300', 'debounce:1500'])
})

test('findConstants and resolveDelay', () => {
  const c = findConstants(code('export const CANDIDATES_DEBOUNCE_MS = 250\nconst GOV_WAIT = 1_500 as const\nconst name = "x"\n'))
  assert.equal(c.get('CANDIDATES_DEBOUNCE_MS'), 250)
  assert.equal(c.get('GOV_WAIT'), 1500)
  assert.equal(resolveDelay('2 * 500', c), 1000)
  assert.equal(resolveDelay('ms', c), null)
  assert.equal(resolveDelay('GOV_WAIT', c), 1500)
})

test('findPauses: raw waits of 60, 80 and a multi-line 400 inside act are all counted, small ones included', () => {
  const src = code(`
    it('a', async () => {
      await new Promise((r) => setTimeout(r, 60))
      await new Promise((r) => setTimeout(r, 80))
      await act(async () => {
        await new Promise(
          (resolve) =>
            setTimeout(
              resolve,
              400,
            ),
        )
      })
    })
  `)
  assert.deepEqual(findPauses(src).map((p) => p.ms), [60, 80, 400])
})

test('findPauses: pause() helpers are found by definition and by the usual names, with literal and constant delays', () => {
  const src = code(`
    const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
    function nap(t) { return new Promise((r) => setTimeout(r, t)) }
    const DEBOUNCE = 20
    it('x', async () => {
      await pause(400)
      await nap(150)
      await pause(Math.ceil(DEBOUNCE * 1.6))
      await sleep(250)
    })
  `)
  const p = findPauses(src, findConstants(src))
  assert.deepEqual(p.filter((x) => x.ms !== null).map((x) => `${x.via}:${x.ms}`), ['pause:400', 'nap:150', 'sleep:250'])
  assert.equal(p.filter((x) => x.ms === null).length, 1, 'a delay that is not a literal is counted with ms null')
})

test('countTests ignores comments and strings, counts skipped apart, counts each() once', () => {
  const src = code(`
    // it('commented out', () => {})
    const text = "it('in a string')"
    describe('x', () => {
      it('a', () => {})
      test('b', () => {})
      it.skip('c', () => {})
      it.todo('d')
      it.each([1, 2, 3])('e %s', () => {})
    })
  `)
  assert.deepEqual(countTests(src), { tests: 3, skipped: 2 })
})

test('countWaits counts waitFor, findBy and findAllBy', () => {
  const src = code('await waitFor(() => x)\nawait screen.findByText("a")\nawait screen.findAllByRole("b")\nscreen.getByText("c")\n')
  assert.deepEqual(countWaits(src), { waitFor: 1, findBy: 2 })
})

test('countRenders: a for loop, a table and a helper called from it.each all count as render loops', () => {
  const src = code(`
    function submitWith(v) { render(<Form />); fireEvent.change(x, v) }
    const setup = () => { render(<Form />) }
    for (const [saved, wanted] of [[1, 2]]) { cleanup(); render(<A saved={saved} />) }
    it.each([['1', true], ['2', false]])('accepts %s', (value, ok) => { submitWith(value) })
    it('plain', () => { render(<A />) })
    it('no render here', () => { expect(1).toBe(1) })
  `)
  assert.deepEqual([...findRenderHelpers(src)].sort(), ['setup', 'submitWith'])
  const r = countRenders(src)
  assert.equal(r.loopRenders, 2)
  assert.equal(r.renders, 4)
})

test('countRenders: a single render outside any loop is not a loop render', () => {
  assert.equal(countRenders(code("it('a', () => { render(<A />) })\nit.each([1])('b', () => { expect(1).toBe(1) })\n")).loopRenders, 0)
})

test('moduleSpecifiers finds imports, re-exports, dynamic imports and vi.mock', () => {
  const src = "import a from './a'\nimport { b } from \"../b\"\nexport * from './c'\nimport './side'\nconst m = await import('./d')\nvi.mock('./e', () => ({}))\n// import x from './nope'\n"
  assert.deepEqual(
    moduleSpecifiers(src).map((s) => s.spec + (s.mocked ? '*' : '')),
    ['./a', '../b', './c', './side', './d', './e*'],
  )
})

// ---------- a small package on disk: the shape of the Nuevo case (the timer is two imports away) ----------

function pkgOn(dir) {
  const w = (rel, text) => {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    writeFileSync(path.join(dir, rel), text)
  }
  w('tsconfig.json', '{ // comment\n "compilerOptions": { "baseUrl": ".", "paths": { "@app/*": ["./src/*"], }, }, }\n')
  w('src/Wizard.test.tsx', `
    import { render } from '@testing-library/react'
    import { Wizard } from './Wizard'
    it('a', async () => {
      render(<Wizard />)
      await new Promise((r) => setTimeout(r, 60))
    })
    it('b', async () => { render(<Wizard />); await screen.findByText('x') })
  `)
  w('src/Wizard.tsx', "import { Picker } from '@app/Picker'\nexport const Wizard = () => <Picker />\n")
  w('src/Picker.tsx', "import { DEBOUNCE_MS } from './timing.js'\nexport function Picker() {\n  useEffect(() => {\n    const t = setTimeout(async () => {\n      await go()\n    }, DEBOUNCE_MS)\n  }, [])\n}\n")
  w('src/timing.ts', 'export const DEBOUNCE_MS = 250\n')
  w('src/Quiet.test.tsx', "import { render } from '@testing-library/react'\nit('x', () => { render(<p />) })\n")
  w('node_modules/.vite/vitest/abc/results.json', JSON.stringify({ version: '4.1.12', results: [[':src/Wizard.test.tsx', { duration: 3000, failed: false }], [':src/Quiet.test.tsx', { duration: 1000, failed: false }], [':src/Gone.test.tsx', { duration: 9, failed: false }]] }))
}

test('followImports follows aliases, .js to .ts, and stops at the depth cap', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rank-tests-test-'))
  try {
    pkgOn(dir)
    const names = (depth) => followImports(path.join(dir, 'src/Wizard.test.tsx'), dir, { depth }).map((f) => `${path.basename(f.file)}@${f.depth}`)
    assert.deepEqual(names(1), ['Wizard.tsx@1'])
    assert.deepEqual(names(2), ['Wizard.tsx@1', 'Picker.tsx@2'])
    assert.deepEqual(names(3), ['Wizard.tsx@1', 'Picker.tsx@2', 'timing.ts@3'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('analyseFile finds the debounce two modules away and the small raw pause; depth 1 would have missed it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rank-tests-test-'))
  try {
    pkgOn(dir)
    const file = path.join(dir, 'src/Wizard.test.tsx')
    const deep = analyseFile(file, dir, { depth: 4, minMs: 50, maxMs: 2000 })
    assert.deepEqual(deep.timers.map((t) => `${t.ms}@${t.depth}`), ['250@2'])
    assert.equal(deep.tests, 2)
    assert.equal(deep.pauseCount, 1)
    assert.equal(deep.longPauseCount, 1)
    assert.equal(deep.waits, 1)
    assert.equal(deep.leverC, true)
    const shallow = analyseFile(file, dir, { depth: 1, minMs: 100, maxMs: 2000 })
    assert.equal(shallow.timers.length, 0, 'the 250 ms debounce is not reachable at depth 1')
    assert.equal(shallow.leverC, false, 'and the 60 ms pause is below min-ms 100: this file is ruled out by that setting')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rank: shares from results.json, stale entries skipped, files with nothing to wait on are ruled out', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rank-tests-test-'))
  try {
    pkgOn(dir)
    const res = rank(dir, { depth: 4, minMs: 50, maxMs: 2000, report: null })
    assert.deepEqual(res.files.map((f) => f.file), ['src/Wizard.test.tsx', 'src/Quiet.test.tsx'])
    assert.equal(res.files[0].share, 75)
    assert.equal(res.files[0].leverC, true)
    assert.equal(res.files[1].leverC, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rank: a JSON report gives ran-test counts and the median test', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rank-tests-test-'))
  try {
    pkgOn(dir)
    const report = path.join(dir, 'report.json')
    writeFileSync(report, JSON.stringify({ testResults: [{ name: path.join(dir, 'src/Wizard.test.tsx'), startTime: 0, endTime: 900, assertionResults: [{ duration: 10 }, { duration: 300 }, { duration: 500 }] }] }))
    const res = rank(dir, { depth: 4, minMs: 50, maxMs: 2000, report })
    assert.equal(res.files[0].ranTests, 3)
    assert.equal(res.files[0].medianTestMs, 300)
    assert.equal(res.files[0].seconds, 0.9)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a test file that names the delay constant inside vi.mock is marked overridden', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rank-tests-test-'))
  try {
    mkdirSync(path.join(dir, 'src'), { recursive: true })
    writeFileSync(path.join(dir, 'src/timing.ts'), 'export const SEARCH_DEBOUNCE_MS = 250\n')
    writeFileSync(path.join(dir, 'src/Box.tsx'), "import { SEARCH_DEBOUNCE_MS } from './timing'\nexport const Box = () => { setTimeout(() => go(), SEARCH_DEBOUNCE_MS) }\n")
    writeFileSync(path.join(dir, 'src/Box.test.tsx'), "import { Box } from './Box'\nvi.mock('./timing', async (orig) => ({ ...(await orig()), SEARCH_DEBOUNCE_MS: 20 }))\nit('x', () => {})\n")
    const r = analyseFile(path.join(dir, 'src/Box.test.tsx'), dir, { depth: 4, minMs: 100, maxMs: 2000 })
    assert.equal(r.timers[0].ms, 250)
    assert.equal(r.timers[0].overridden, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
