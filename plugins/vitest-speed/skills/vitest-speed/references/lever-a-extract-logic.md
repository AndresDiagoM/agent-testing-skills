# Lever A, narrowed: move a table-driven rule out of render tests

Use it for ONE pattern: a render test that loops over a table of inputs, a boundary pair, or a list of languages, where the thing checked is a rule and not the wiring. Evidence: one heavy file (101 tests) of one project, Vitest 4.1.12, jsdom 27, `--maxWorkers=1`.

## What the pilot found: as a general move it did not pay

| Class (101 tests) | Count | Outcome |
|---|---:|---|
| Pure, no render | 9 | Moved verbatim. They cost about 10 ms in total: no gain |
| Logic trapped in the component, extractable | 11 | 3 acted on, 1 extracted but its render test kept, 7 left |
| Needs the DOM (focus, debounce, abort and races, geolocation, map points, paging, bulk select, list states) | 81 | Stay |

Net gain about 2.9 s of about 78 s of test time (3.7 %), load-normalised. The two new node files cost 1.4 to 3.1 s of import when run alone, which cancels most of it. The file was slow because it waits (`lever-c-waits.md`), not because it renders.

Where it DID pay: 3 cases, all a render test over a table, a boundary pair or a language loop.

| Case | Before | After |
|---|---|---|
| Saved page size, table of 5 values | 1,597 ms, 5 renders | 1,007 ms, 3 renders (one per branch) |
| Wrap classes, language loop over a static class | 3,201 ms, 6 renders | 1,957 ms, 3 renders |
| 500 / 501 limit, boundary pair | 635 ms, 2 renders | 0 ms of render, a 1 ms node test |

## Classify first

For each test in the file, (a) pure: no `render(` in the body; (b) a rule behind a table, boundary or language loop; (c) wiring: focus, aria state, races, request counts, map pins.

Signals a test is extractable:
- a loop that calls `cleanup()` and `render()` over a table (`for (const [a, b] of rows)`, `it.each(rows)`);
- a boundary pair with one render each (500 and 501);
- a language loop that checks something language-independent;
- assertions on a value that comes from an input through a constant.

Anti-signals, keep in the DOM: `document.activeElement` or aria state; `findBy` after a `release()` or a gated `fetch`; fake-timer watchdogs; counts of map markers; request counts after `pause(400)`.

`node scripts/rank-tests.mjs` marks `A` for files with a render inside a loop or an `.each` table (also through a helper like `submitWith(...)` defined in the file). `A` means check it.

## Trace before moving

Find the exact expression that decides each assertion. Move it only if the component will call the extracted function for that decision.

- A "name of two characters lists the zone" test looked like a pure `isNarrowed`. The list decision actually ran on the request options in another code path. The render test had to stay.
- A rule that passes through a helper outside the component (`usePageSize.read()`, with no unit test) needs one render row per branch, or the helper loses its coverage.
- Splitting a language loop lowers the runtime test count (24 to 22 assertions across the two files in the pilot). That is acceptable only when the thing checked is static. Say so in the PR.

## The shape of a good change (synthetic example)

Before: `DiscountField.test.tsx` has a dozen render tests that type `'5'`, `'0'`, `'90'`, `'91'`, `'-1'`, `'12.5'`, `'ten'`, `''` and read the message in two languages, plus 2 wiring tests (focus returns to the field, the error is an `alert`).

After:

```ts
// discount-rule.ts: the rule and its texts, imported by the component (same expressions, no behaviour change)
export function parseDiscount(text: string): { ok: true; value: number } | { ok: false; reason: 'empty' | 'range' }
export const messageFor = (lang: Lang, reason: Reason) => TEXT[lang][reason]
```

```ts
// discount-rule.test.ts: node environment, every row that left the render file, plus the boundary rows
it.each([['0', 0], ['90', 90], [' 5 ', 5]])('accepts %j', (text, value) => expect(parseDiscount(text)).toEqual({ ok: true, value }))
it.each([['-1', 'range'], ['91', 'range'], ['12.5', 'range'], ['ten', 'range'], ['', 'empty']])('rejects %j', ...)
```

`DiscountField.test.tsx` keeps the 2 wiring tests and one render per branch (valid, out of range, empty in the second language): about a dozen render tests become 5, and each row that left is now a node test. Those are counts, not a speed claim.

## Checklist for one file

1. Baseline: run it alone twice, keep per-test durations.
2. Find the floor. If timers are most of it, lever A will not pay: say so and use lever C.
3. Classify the tests (a, b, c). Count each class.
4. Trace each (b) assertion to the deciding line.
5. Extract with no behaviour change; run the render file once, green.
6. Write node tests (no jsdom docblock) that carry EVERY assertion that leaves the render file, plus the boundary rows. Keep one render case per branch, including helpers that have no unit test.
7. Move pure tests verbatim, for clarity. Expect no speed gain from that step.
8. Mutation check: break each extracted rule once (`>` to `>=`, drop a class from a constant). A node test must fail. Restore and check `git diff`.
9. Measure: old file and new files twice. Compare per-test sums against the unchanged tests to remove machine noise. Report static `expect(` counts, plus runtime counts for loops that changed.
10. Typecheck through the repo's own runner with dependencies built, lint, format. Then one gate run.

The count before and after goes in the PR: every assertion that leaves a render test reappears in a node test in the same PR.

## What the first hypothesis got wrong

"A jsdom render test costs about 1.2 s": in that file a render cost about 11 ms and the rest of each test was waiting. "Many tests really check logic": 9 were pure and already cheap, 11 touched extractable logic, 81 checked wiring.
