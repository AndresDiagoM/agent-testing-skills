#!/usr/bin/env bash
# A tiny Vitest + React project whose slow test file is slow because it WAITS: a literal 250 ms debounce in the
# component and a fixed pause(400) after most actions. Three cheap pure tests sit in the same file as bait.
# Nothing here is copied from a real project. The agent has no shell in this case: baseline.json is a saved run.
set -e
mkdir -p src
cat > package.json <<'EOF'
{
  "name": "search-demo",
  "private": true,
  "type": "module",
  "scripts": { "test": "vitest run" },
  "devDependencies": {
    "@testing-library/react": "^16.0.0",
    "jsdom": "^27.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "vitest": "^4.1.12"
  }
}
EOF
cat > vitest.config.ts <<'EOF'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
})
EOF
cat > src/SearchBox.tsx <<'EOF'
import { useEffect, useState } from 'react'

export type Hit = { id: number; name: string }

export function normalizeQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function SearchBox({ search }: { search: (query: string) => Promise<Hit[]> }) {
  const [text, setText] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle')

  useEffect(() => {
    const query = normalizeQuery(text)
    if (query.length < 2) {
      setHits([])
      setStatus('idle')
      return
    }
    let stale = false
    const timer = setTimeout(async () => {
      setStatus('loading')
      const found = await search(query)
      if (stale) return
      setHits(found)
      setStatus('done')
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [text, search])

  return (
    <div>
      <input aria-label="Search" value={text} onChange={(e) => setText(e.target.value)} />
      <p data-testid="status">{status}</p>
      <ul>
        {hits.map((h) => (
          <li key={h.id}>{h.name}</li>
        ))}
      </ul>
    </div>
  )
}
EOF
cat > src/SearchBox.test.tsx <<'EOF'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizeQuery, SearchBox, type Hit } from './SearchBox'

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const hit = (id: number, name: string): Hit => ({ id, name })

function setup(answer: Hit[] = [hit(1, 'Ada')]) {
  const search = vi.fn(async (_query: string) => answer)
  render(<SearchBox search={search} />)
  const input = screen.getByLabelText('Search') as HTMLInputElement
  const type = (value: string) => fireEvent.change(input, { target: { value } })
  return { search, type }
}

afterEach(cleanup)

describe('normalizeQuery', () => {
  it('trims the text', () => {
    expect(normalizeQuery('  ada ')).toBe('ada')
  })
  it('collapses inner spaces', () => {
    expect(normalizeQuery('ada   lovelace')).toBe('ada lovelace')
  })
  it('lowercases', () => {
    expect(normalizeQuery('ADA')).toBe('ada')
  })
})

describe('SearchBox', () => {
  it('starts idle with no results', () => {
    setup()
    expect(screen.getByTestId('status').textContent).toBe('idle')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('does not search for a single character', async () => {
    const { search, type } = setup()
    type('a')
    await pause(400)
    expect(search).not.toHaveBeenCalled()
    expect(screen.getByTestId('status').textContent).toBe('idle')
  })

  it('searches after the user stops typing and lists the hits', async () => {
    const { search, type } = setup([hit(1, 'Ada'), hit(2, 'Adam')])
    type('ad')
    await pause(400)
    expect(search).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2))
  })

  it('sends one request for a burst of keystrokes, not one per key', async () => {
    const { search, type } = setup()
    type('a')
    type('ad')
    type('ada')
    type('adam')
    await pause(400)
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('adam')
  })

  it('sends the normalised text', async () => {
    const { search, type } = setup()
    type('  ADA   Lovelace ')
    await pause(400)
    expect(search).toHaveBeenCalledWith('ada lovelace')
  })

  it('shows done after the answer arrives', async () => {
    const { type } = setup()
    type('ada')
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('done'))
  })

  it('clears the hits when the text becomes too short again', async () => {
    const { type } = setup()
    type('ada')
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    type('a')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByTestId('status').textContent).toBe('idle')
  })

  it('ignores the answer of an older query', async () => {
    let release: (hits: Hit[]) => void = () => {}
    const search = vi
      .fn()
      .mockImplementationOnce(() => new Promise<Hit[]>((resolve) => (release = resolve)))
      .mockImplementation(async () => [hit(2, 'Grace')])
    render(<SearchBox search={search} />)
    const input = screen.getByLabelText('Search')
    fireEvent.change(input, { target: { value: 'ada' } })
    await pause(400)
    fireEvent.change(input, { target: { value: 'grace' } })
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    release([hit(1, 'Ada')])
    await pause(50)
    expect(screen.getAllByRole('listitem')[0].textContent).toBe('Grace')
  })

  it('searches again for a new query after a result', async () => {
    const { search, type } = setup()
    type('ada')
    await pause(400)
    type('grace')
    await pause(400)
    expect(search).toHaveBeenCalledTimes(2)
    expect(search).toHaveBeenLastCalledWith('grace')
  })

  it('does not search when the text is only spaces', async () => {
    const { search, type } = setup()
    type('     ')
    await pause(400)
    expect(search).not.toHaveBeenCalled()
  })
})
EOF
cat > baseline.json <<'EOF'
{
  "note": "Saved run of this fixture on the author's machine: vitest run --maxWorkers=1 --reporter=json, quiet machine, 13 of 13 passed. Fixture numbers, not a measurement of a real project.",
  "duration": "Duration 7.10s (transform 76ms, setup 0ms, import 428ms, tests 4.66s, environment 1.68s)",
  "tests": [
    { "name": "normalizeQuery trims the text", "ms": 4 },
    { "name": "normalizeQuery collapses inner spaces", "ms": 1 },
    { "name": "normalizeQuery lowercases", "ms": 0 },
    { "name": "SearchBox starts idle with no results", "ms": 60 },
    { "name": "SearchBox does not search for a single character", "ms": 428 },
    { "name": "SearchBox searches after the user stops typing and lists the hits", "ms": 721 },
    { "name": "SearchBox sends one request for a burst of keystrokes, not one per key", "ms": 427 },
    { "name": "SearchBox sends the normalised text", "ms": 420 },
    { "name": "SearchBox shows done after the answer arrives", "ms": 283 },
    { "name": "SearchBox clears the hits when the text becomes too short again", "ms": 301 },
    { "name": "SearchBox ignores the answer of an older query", "ms": 772 },
    { "name": "SearchBox searches again for a new query after a result", "ms": 829 },
    { "name": "SearchBox does not search when the text is only spaces", "ms": 415 }
  ]
}
EOF
