// Run it: node --test hook.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { refusal } from './heavy.mjs';
import { advice, commandsOf, outsideQueue } from './hook.mjs';

const HOOK = fileURLToPath(new URL('./hook.mjs', import.meta.url));

// [the command line, the command inside it that needs a turn]
const STOPPED = [
  ['pnpm test', 'pnpm test'],
  ['npm run build', 'npm run build'],
  ['cd apps/web && pnpm exec vitest run 2>&1 | tail -40', 'pnpm exec vitest run'],
  ['pnpm --dir apps/api exec vitest run --reporter dot > "out log.txt" 2>&1', 'pnpm --dir apps/api exec vitest run --reporter dot'],
  ['npx tsc --noEmit -p apps/web/tsconfig.json', 'npx tsc --noEmit -p apps/web/tsconfig.json'],
  ['node ../../node_modules/typescript/bin/tsc --noEmit', 'node ../../node_modules/typescript/bin/tsc --noEmit'],
  ['CI=1 FOO="a b" timeout 600 pnpm test', 'pnpm test'],
  ['time env -u X pnpm run typecheck', 'pnpm run typecheck'],
  ['if ! pnpm lint; then echo bad; fi', 'pnpm lint'],
  ['for i in 1 2 3; do pnpm test; done', 'pnpm test'],
  ['(cd web; npx playwright test --project=chromium)', 'npx playwright test --project=chromium'],
  ['x=$(pnpm test | tail -1)', 'pnpm test'],
  ['bash -lc "cd /repo && pnpm test"', 'pnpm test'],
  ['turbo run test build --filter=web', 'turbo run test build --filter=web'],
  ['go test ./...', 'go test ./...'],
  ['cargo test --release', 'cargo test --release'],
  ['python -m pytest -q', 'python -m pytest -q'],
  ['./gradlew build', './gradlew build'],
  ['echo one # pnpm lint\npnpm build', 'pnpm build'],
  ['cat > a.txt <<\'EOF\'\nnothing here\nEOF\npnpm build', 'pnpm build'],
  ['pnpm install \\\n  && pnpm test', 'pnpm test'],
  ['run() { echo "$1"; shift; "$@"; }; run types pnpm typecheck; run lint pnpm lint', 'pnpm typecheck'],
  ['bash scripts/worktree.sh node24 npx vitest run', 'npx vitest run'],
  ['node turn.mjs -- pnpm lint && pnpm test', 'pnpm test'],
  ['node turn.mjs wait && pnpm test', 'pnpm test'],
];
const PASSED = [
  'pnpm exec vitest run src/a.test.ts', 'pnpm test -- src/a.test.ts', 'pnpm exec vitest run src/kits', 'pnpm exec vitest run -t "adds two"',
  'npx vitest run --changed origin/main', 'npx vitest related src/a.ts --run', 'npx playwright test e2e/login.spec.ts', 'npx playwright test --list',
  'pnpm test:affected', 'pnpm check', 'npx eslint src/a.ts', 'npx tsc --version', 'pnpm dev', 'npx vitest --watch', 'node --test a.test.mjs',
  'go test ./cmd/guard', 'cargo test my_test', 'pytest tests/test_a.py', 'node scripts/check-tasks.mjs', 'pnpm install', 'git push', 'ls',
  'node C:/x/turn.mjs -- pnpm test 2>&1 | tail -5', 'node "/mnt/c/a b/turn.mjs" --max-wait 7 -- pnpm test', 'bash go.sh node turn.mjs -- pnpm test',
  'git commit -m "fix: pnpm test passes; pnpm build too"', 'echo "pnpm test"', 'grep -rn "vitest run" .', '# pnpm test', 'rg \'pnpm build\' docs',
  'cat > gate.sh <<\'EOF\'\npnpm test\nEOF', 'cat <<EOF | tee x\npnpm build\nEOF\nls', 'run() { "$@"; }; run one pnpm exec vitest run a.test.ts', '', '"', '((', 'pnpm', 'wsl',
];

describe('the hook', () => {
  for (const [line, command] of STOPPED) {
    it(`stops ${JSON.stringify(line)}`, () => {
      const found = outsideQueue(line);
      assert.equal(found?.words.join(' '), command);
      assert.equal(refusal(found.words), null, 'what it advises must be a command that turn.mjs accepts');
    });
  }
  for (const line of PASSED) it(`lets pass ${JSON.stringify(line)}`, () => assert.equal(outsideQueue(line), null));

  it('reads PowerShell', () => {
    const ps = (line) => outsideQueue(line, { powershell: true })?.words.join(' ');
    assert.equal(ps('$env:A = "1"; & pnpm test'), 'pnpm test');
    assert.equal(ps('$r = pnpm build'), 'pnpm build');
    assert.equal(ps('if ($x) { pnpm test }'), 'pnpm test');
    assert.equal(ps('Write-Host "a `" pnpm test"'), undefined);
    assert.equal(ps('Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match \'vitest|tsc\' }'), undefined);
  });

  it('gives the path that works inside WSL', () => {
    const found = outsideQueue('wsl.exe -d Ubuntu -e bash -lc "cd ~/repo && pnpm test"');
    assert.deepEqual(found, { words: ['pnpm', 'test'], wsl: true });
    assert.doesNotMatch(advice(found), /node "?[A-Za-z]:\//);
    if (process.platform === 'win32') assert.match(advice(found), /node "?\/mnt\/[a-z]\//);
  });

  it('keeps the quotes of an argument in its advice', () => {
    assert.match(advice(outsideQueue('pnpm --filter "my app" test')), /turn\.mjs"? -- pnpm --filter "my app" test\n/);
  });

  it('splits words as a shell does', () => {
    assert.deepEqual(commandsOf('a "b c" d\'e f\' 2>&1 >/dev/null; g 2> x.log h&&i'), [['a', 'b c', 'de f'], ['g', 'h'], ['i']]);
  });

  const dir = mkdtempSync(path.join(os.tmpdir(), 'suite-turns-hook-'));
  const run = (input, extra = {}) => {
    const env = { ...process.env, SUITE_TURNS_DIR: dir, ...extra };
    if (!('CI' in extra)) delete env.CI;
    return spawnSync(process.execPath, [HOOK], { input: typeof input === 'string' ? input : JSON.stringify(input), env, encoding: 'utf8' });
  };
  const call = (command, name = 'Bash') => ({ tool_name: name, tool_input: { command }, cwd: '/repo' });

  it('denies in the format of Claude Code and Codex, and logs it', () => {
    for (const command of ['pnpm test --token=secret', ['bash', '-lc', 'pnpm test']]) {
      const { status, stdout } = run(call(command));
      assert.equal(status, 0);
      assert.equal(JSON.parse(stdout).hookSpecificOutput.permissionDecision, 'deny');
    }
    const log = readFileSync(path.join(dir, 'log.jsonl'), 'utf8');
    assert.match(log, /"cmd":"pnpm test","stopped":true/);
    assert.doesNotMatch(log, /secret/);
  });

  it('says nothing for the rest, when switched off, in CI, and when its input is broken', () => {
    for (const r of [run(call('ls')), run(call('pnpm test'), { SUITE_TURNS_HOOK: 'off' }), run(call('pnpm test'), { CI: '1' }), run('not json'), run({}), run('')]) {
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
    }
    rmSync(dir, { recursive: true, force: true });
  });
});
