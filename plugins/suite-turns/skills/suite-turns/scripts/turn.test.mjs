// node --test turn.test.mjs   (every test uses its own queue)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { refusal } from './heavy.mjs';

const TURN = fileURLToPath(new URL('./turn.mjs', import.meta.url));
const WIN = process.platform === 'win32';
const root = mkdtempSync(path.join(os.tmpdir(), 'suite-turns-'));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;

// A queue of its own, and a script that notes when it starts and ends.
function queue(parent = root) {
  const dir = mkdtempSync(path.join(parent, 'q-'));
  const notes = path.join(dir, 'notes.txt');
  const job = path.join(dir, 'job-test.mjs');
  writeFileSync(job, `import { appendFileSync } from 'node:fs';
const [,, id, ms, code = '0'] = process.argv; const note = (t) => appendFileSync(${JSON.stringify(notes)}, t + ' ' + id + '\\n');
note('start'); setTimeout(() => { note('end'); process.exit(Number(code)); }, Number(ms));`);
  const env = { ...process.env, SUITE_TURNS_NAME: `test-${process.pid}-${++n}`, SUITE_TURNS_DIR: dir };
  delete env.CI; delete env.SUITE_TURNS_HELD; delete env.VITEST_MAX_WORKERS;
  env.SUITE_TURNS_WSL = process.env.TEST_WSL_BRIDGE ? 'on' : 'off'; // the bridge has its own run: TEST_WSL_BRIDGE=1
  const turn = (args, extra = {}, cwd = dir) => {
    const child = spawn(process.execPath, [TURN, ...args], { env: { ...env, ...extra }, cwd });
    const result = { child, out: '', err: '' };
    child.stdout.on('data', (d) => { result.out += d; });
    child.stderr.on('data', (d) => { result.err += d; });
    result.done = new Promise((r) => child.on('close', (code) => r({ code, out: result.out, err: result.err })));
    return result;
  };
  const read = () => (existsSync(notes) ? readFileSync(notes, 'utf8').trim().split('\n') : []);
  const until = async (test, what, ms = 20_000) => {
    for (const end = Date.now() + ms; Date.now() < end;) { if (await test()) return; await sleep(50); }
    assert.fail(`never happened: ${what}`);
  };
  return { dir, job, env, turn, read, until, node: (...args) => ['--', process.execPath, job, ...args] };
}

describe('suite-turns', { concurrency: 6 }, () => {
  it('runs one at a time, in the order of arrival', async () => {
    const q = queue();
    const runs = [];
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      runs.push(q.turn(q.node(id, id === 'a' ? (process.env.TEST_WSL_BRIDGE ? '15000' : '4000') : '100')));
      const count = runs.length;
      await q.until(async () => (count === 1 ? q.read().length > 0 : (await q.turn(['status']).done).out.includes(`waiting ${count - 1}:`)), `${id} in the queue`);
    }
    const results = await Promise.all(runs.map((r) => r.done));
    assert.deepEqual(results.map((r) => r.code), [0, 0, 0, 0, 0]);
    assert.deepEqual(q.read(), ['a', 'b', 'c', 'd', 'e'].flatMap((id) => [`start ${id}`, `end ${id}`]));
    assert.match(results[1].err, /busy: .*number 1 in the queue/);
  });

  // On macOS the folders of the other tests are too long for a socket, and this one is not.
  it('works in a folder with a short path', async () => {
    const q = queue(WIN ? root : '/tmp');
    const first = q.turn(q.node('a', '1500'));
    await q.until(() => q.read().length === 1, 'the first run');
    const second = await q.turn(q.node('b', '10')).done;
    await first.done;
    assert.match(second.err, /busy: .*number 1 in the queue/);
    assert.deepEqual(q.read(), ['start a', 'end a', 'start b', 'end b']);
    rmSync(q.dir, { recursive: true, force: true, maxRetries: 5 });
  });

  it('never overlaps when many start at the same moment', async () => {
    const q = queue();
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => q.turn(q.node(String(i), '60')).done));
    assert.ok(results.every((r) => r.code === 0));
    const lines = q.read();
    assert.equal(lines.length, 16);
    for (let i = 0; i < 16; i += 2) assert.equal(lines[i].replace('start', 'end'), lines[i + 1]);
  });

  it('passes the exit code on and logs the run', async () => {
    const q = queue();
    assert.equal((await q.turn(q.node('a', '10', '7')).done).code, 7);
    const line = JSON.parse(readFileSync(path.join(q.dir, 'log.jsonl'), 'utf8'));
    assert.equal(line.exit, 7);
    assert.equal(line.waited_s, 0);
  });

  it('gives up with 75 and does not run the command', async () => {
    const q = queue();
    const first = q.turn(q.node('a', '4000'));
    await q.until(() => q.read().length === 1, 'the first run');
    const second = await q.turn(['--max-wait', '0.02', ...q.node('b', '10')]).done;
    assert.equal(second.code, 75);
    assert.match(second.err, /nothing was run/);
    await first.done;
    assert.deepEqual(q.read(), ['start a', 'end a']);
  });

  it('a waiter that is killed leaves the queue', async () => {
    const q = queue();
    const first = q.turn(q.node('a', '2500'));
    await q.until(() => q.read().length === 1, 'the first run');
    const second = q.turn(q.node('b', '10'));
    await q.until(() => /number 1/.test(second.err), 'b waits');
    const third = q.turn(q.node('c', '10'));
    await q.until(() => /number 2/.test(third.err), 'c waits');
    second.child.kill('SIGKILL');
    await Promise.all([first.done, third.done]);
    assert.deepEqual(q.read(), ['start a', 'end a', 'start c', 'end c']);
  });

  it('a holder that is killed frees the turn, but only when its command has ended', async () => {
    const q = queue();
    // It works until it is told to stop, so that a slow look at the processes cannot miss it.
    const stop = path.join(q.dir, 'stop');
    const job = path.join(q.dir, 'long-test.mjs');
    writeFileSync(job, `import { appendFileSync, existsSync } from 'node:fs';
const note = (t) => appendFileSync(${JSON.stringify(path.join(q.dir, 'notes.txt'))}, t + ' a\\n'); const from = Date.now(); note('start');
setInterval(() => { if (existsSync(${JSON.stringify(stop)}) || Date.now() - from > 90000) { note('end'); process.exit(0); } }, 50);`);
    // As pnpm.cmd does: on Windows cmd.exe dies with turn.mjs, and what it started does not.
    const pnpm = path.join(q.dir, 'pnpm.cmd');
    writeFileSync(pnpm, `@"${process.execPath}" "${job}"\r\n`);
    const first = q.turn(WIN ? ['--', pnpm, 'test'] : ['--', process.execPath, job]);
    await q.until(() => q.read().length === 1, 'the first run');
    await sleep(300);
    first.child.kill('SIGKILL');
    const second = q.turn(q.node('b', '10'));
    await q.until(() => /was cut off, but its command still works/.test(second.err), 'the second sees what is left', 60_000);
    await sleep(500);
    assert.deepEqual(q.read(), ['start a']);
    writeFileSync(stop, '');
    assert.equal((await second.done).code, 0);
    assert.deepEqual(q.read(), ['start a', 'end a', 'start b', 'end b']);
  });

  it('is not blocked by the note of a run that is long gone', async () => {
    const q = queue();
    // This very process lives, but it did not start at that time: a number used again.
    writeFileSync(path.join(q.dir, `suite-turns-${q.env.SUITE_TURNS_NAME}.running.json`), JSON.stringify({ child: process.pid, started: 1, cwd: 'x' }));
    assert.equal((await q.turn(['--max-wait', '0.2', ...q.node('a', '10')]).done).code, 0);
  });

  it('a turn inside a turn runs at once', async () => {
    const q = queue();
    const outer = path.join(q.dir, 'gate.mjs');
    writeFileSync(outer, `import { spawnSync } from 'node:child_process';
process.exit(spawnSync(process.execPath, ${JSON.stringify([TURN, ...q.node('inner', '10')])}, { stdio: 'inherit' }).status);`);
    const result = await q.turn(['--max-wait', '0.2', '--', process.execPath, outer]).done;
    assert.equal(result.code, 0);
    assert.deepEqual(q.read(), ['start inner', 'end inner']);
  });

  it('an old token does not skip the queue', async () => {
    const q = queue();
    const first = q.turn(q.node('a', '1500'));
    await q.until(() => q.read().length === 1, 'the first run');
    await q.turn(q.node('b', '10'), { SUITE_TURNS_HELD: '1:1' }).done;
    await first.done;
    assert.deepEqual(q.read(), ['start a', 'end a', 'start b', 'end b']);
  });

  it('with CI set there is no queue', async () => {
    const q = queue();
    const first = q.turn(q.node('a', '1500'));
    await q.until(() => q.read().length === 1, 'the first run');
    await q.turn(q.node('b', '10'), { CI: '1' }).done;
    await first.done;
    assert.deepEqual(q.read(), ['start a', 'start b', 'end b', 'end a']);
  });

  it('sets the workers only when asked', async () => {
    const q = queue();
    const file = path.join(q.dir, 'show-test.mjs');
    writeFileSync(file, 'console.log("w=" + process.env.VITEST_MAX_WORKERS)');
    const show = ['--', process.execPath, file];
    assert.match((await q.turn(show).done).out, /w=undefined/);
    assert.match((await q.turn(show, { VITEST_MAX_WORKERS: '3' }).done).out, /w=3/);
    assert.match((await q.turn(['--workers', '5', ...show]).done).out, /w=5/);
  });

  it('says what is wrong with a bad call', async () => {
    const q = queue();
    assert.equal((await q.turn([]).done).code, 2);
    assert.equal((await q.turn(['pnpm', 'test']).done).code, 2);
    assert.equal((await q.turn(['--workers', 'x', '--', 'node']).done).code, 2);
    assert.equal((await q.turn(['--max-wait', '7h', 'wait']).done).code, 2);
    assert.equal((await q.turn(['wait', '--max-wait', '7m']).done).code, 0);
    assert.equal((await q.turn(['wait', '--', 'pnpm', 'test']).done).code, 2);
    assert.equal((await q.turn(['--', path.join(q.dir, 'gradlew'), 'test']).done).code, 127);
    assert.match((await q.turn(['status']).done).out, /^free/);
  });

  it('refuses what is not a suite, a build or a check, and runs nothing', async () => {
    const q = queue();
    const push = await q.turn(['--', 'git', 'push']).done;
    assert.equal(push.code, 2);
    assert.match(push.err, /wait && git push/);
    assert.equal((await q.turn(['--', 'pnpm', 'dev']).done).code, 2);
  });

  it('wait gives up with 75, and leaves the queue when it is killed', async () => {
    const q = queue();
    const first = q.turn(q.node('a', '1500'));
    await q.until(() => q.read().length === 1, 'the first run');
    assert.equal((await q.turn(['wait', '--max-wait', '0.005']).done).code, 75);
    const second = q.turn(['wait']);
    await q.until(() => /number 1/.test(second.err), 'wait is in the queue');
    second.child.kill('SIGKILL');
    await first.done;
    await q.until(async () => (await q.turn(['status']).done).out.startsWith('free'), 'the turn is free');
  });

  it('wait keeps the turn for the next command from its folder, before those that came first', async () => {
    const q = queue();
    const other = path.join(root, `other-${n}`);
    mkdirSync(other);
    const waited = q.turn(['wait'], { SUITE_TURNS_RESERVE_MS: '20000' });
    assert.equal((await waited.done).code, 0);
    assert.match((await q.turn(['status']).done).out, /reserved for the next command/);
    const stranger = q.turn(q.node('stranger', '10'), {}, other);
    await q.until(() => /number 1/.test(stranger.err), 'the stranger waits');
    const from = Date.now();
    await q.turn(q.node('mine', '600')).done;
    assert.ok(Date.now() - from < 5000, 'it did not wait for the reservation to end');
    await stranger.done;
    assert.deepEqual(q.read(), ['start mine', 'end mine', 'start stranger', 'end stranger']);
  });

  it('a reservation that nobody uses ends by itself', async () => {
    const q = queue();
    const other = path.join(root, `other-${n}`);
    mkdirSync(other);
    await q.turn(['wait'], { SUITE_TURNS_RESERVE_MS: '700' }).done;
    assert.equal((await q.turn(['--max-wait', '0.2', ...q.node('stranger', '10')], {}, other).done).code, 0);
  });

  it('hands arguments over unchanged, also to .cmd files', async () => {
    const q = queue();
    const args = ['plain', 'two words', 'a"b', 'c&d', '100%', '%PATH%', 'x^y', 'trailing\\', '(p)', 'e|f>g', ''];
    const show = path.join(q.dir, 'show args-test.mjs');
    writeFileSync(show, 'console.log(JSON.stringify(process.argv.slice(2)))');
    const direct = await q.turn(['--', process.execPath, show, ...args]).done;
    assert.deepEqual(JSON.parse(direct.out), args);
    if (!WIN) return;
    const shim = path.join(q.dir, 'with space', 'pnpm.cmd');
    mkdirSync(path.dirname(shim));
    writeFileSync(shim, `@"${process.execPath}" "${show}" %*\r\n`);
    // A double quote inside an argument does not survive a .cmd file's own %*, with or without turn.mjs.
    const plain = args.filter((a) => a !== 'a"b');
    const viaCmd = await q.turn(['--', shim, 'test', ...plain]).done;
    assert.deepEqual(JSON.parse(viaCmd.out), ['test', ...plain]);
  });
});

describe('which commands take turns', () => {
  const line = (text) => refusal(text.split(' '));
  for (const text of ['pnpm test', 'npm run test:unit', 'pnpm --filter @repo/web test --maxWorkers=2', 'pnpm -r --workspace-concurrency=1 --if-present test',
    'pnpm --filter web exec vitest run src/a', 'pnpm exec playwright test', 'npx vitest run', 'npx --no-install tsc --noEmit', 'yarn build', 'bun test',
    'node node_modules/turbo/bin/turbo build', 'node node_modules/vitest/vitest.mjs run', 'node scripts/gate.mjs', 'node --test', 'turbo run test:impact',
    'cargo test --locked', 'go test ./...', './gradlew :app:testDebug', 'mvn clean verify', 'python -m pytest -q', 'uv run pytest', 'make test', 'supabase test db',
    'C:/tools/pnpm.cmd typecheck']) it(`yes: ${text}`, () => assert.equal(line(text), null));
  for (const text of ['git push', 'git -C x push origin main', 'gh pr merge 1', 'rm -r x', 'pnpm add evil', 'pnpm -C x add evil', 'pnpm install', 'npm ci', 'npm publish',
    'pnpm dlx evil', 'npx evil', 'pnpm exec git push', 'npx git push', 'pnpm --script-shell=evil test', 'pnpm -c exec vitest', 'pnpm run deploy', 'pnpm dev', 'vitest --watch',
    'next dev', 'vite', 'node -e x', 'node scripts/deploy.mjs', 'node scripts/gh-secret-set.mjs', 'node', 'python -c x', 'bash gate.sh', 'sh -c x', 'cmd /c x', 'pwsh -c x', 'powershell x',
    'make deploy', 'make test deploy', 'mvn deploy', 'gradle publish', 'docker compose up', 'env x pnpm test', 'X=1 pnpm test', 'constructor', 'toString x',
  ]) it(`no: ${text}`, () => assert.notEqual(line(text), null));
  it('no: a shell line in one argument', () => { assert.notEqual(refusal(['pnpm test && git push']), null); assert.notEqual(refusal([]), null); });
});
