#!/usr/bin/env bash
# A tiny Vitest + React project. QuantityForm.tsx holds a validation rule (whole number from 1 to 100) and its error
# texts in two languages. QuantityForm.test.tsx checks the RULE with 12 render tests (a table of inputs, a boundary
# pair, a list of languages) and the WIRING with 2 render tests (focus moves to the field, the error is an alert).
# Nothing here is copied from a real project.
set -e
mkdir -p src
cat > package.json <<'EOF'
{
  "name": "quantity-demo",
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

// Default environment is node. A file that needs the DOM says so with a docblock: // @vitest-environment jsdom
export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
})
EOF
cat > src/QuantityForm.tsx <<'EOF'
import { useRef, useState } from 'react'

export type Lang = 'en' | 'es'

const TEXT = {
  en: { label: 'Quantity', submit: 'Order', range: 'Enter a whole number from 1 to 100', empty: 'Enter a quantity' },
  es: { label: 'Cantidad', submit: 'Pedir', range: 'Escribe un número entero de 1 a 100', empty: 'Escribe una cantidad' },
}

export function QuantityForm({ lang, onSubmit }: { lang: Lang; onSubmit: (quantity: number) => void }) {
  const t = TEXT[lang]
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const raw = text.trim()
    const n = Number(raw)
    if (raw === '') {
      setError(t.empty)
    } else if (!Number.isInteger(n) || n < 1 || n > 100) {
      setError(t.range)
    } else {
      setError(null)
      onSubmit(n)
      return
    }
    input.current?.focus()
  }

  return (
    <form onSubmit={submit}>
      <label>
        {t.label}
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit">{t.submit}</button>
    </form>
  )
}
EOF
cat > src/QuantityForm.test.tsx <<'EOF'
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuantityForm, type Lang } from './QuantityForm'

function submitWith(value: string, lang: Lang = 'en') {
  const onSubmit = vi.fn()
  render(<QuantityForm lang={lang} onSubmit={onSubmit} />)
  const field = screen.getByRole('textbox')
  fireEvent.change(field, { target: { value } })
  fireEvent.click(screen.getByRole('button'))
  return { onSubmit, field }
}

afterEach(cleanup)

describe('which quantities are accepted', () => {
  it.each([
    ['1', 1],
    ['50', 50],
    [' 7 ', 7],
  ])('accepts %j', (value, expected) => {
    const { onSubmit } = submitWith(value)
    expect(onSubmit).toHaveBeenCalledWith(expected)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each(['0', '-5', '3.5', 'abc'])('rejects %j with the range message', (value) => {
    const { onSubmit } = submitWith(value)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number from 1 to 100')
  })

  it('asks for a quantity when the field is empty', () => {
    const { onSubmit } = submitWith('')
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Enter a quantity')
  })
})

describe('the limit of 100', () => {
  it('accepts 100', () => {
    const { onSubmit } = submitWith('100')
    expect(onSubmit).toHaveBeenCalledWith(100)
  })

  it('rejects 101', () => {
    const { onSubmit } = submitWith('101')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('texts per language', () => {
  it('says the range in English', () => {
    submitWith('0', 'en')
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number from 1 to 100')
  })

  it('says the range in Spanish', () => {
    submitWith('0', 'es')
    expect(screen.getByRole('alert').textContent).toBe('Escribe un número entero de 1 a 100')
  })
})

describe('wiring', () => {
  it('moves the focus back to the field when the value is invalid', () => {
    const { field } = submitWith('abc')
    expect(document.activeElement).toBe(field)
  })

  it('announces the error as an alert and removes it after a valid submit', () => {
    const { field } = submitWith('abc')
    expect(screen.getByRole('alert')).toBeTruthy()
    fireEvent.change(field, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
EOF
