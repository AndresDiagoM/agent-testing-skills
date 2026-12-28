// Which commands turn.mjs accepts: test suites, builds, type checks and linters, in the forms written here.
//
// Why not any command: guards, permission rules and approval prompts read the command line. A wrapper that
// runs anything would carry `git push` or `rm` past all of them. So what is not known here is refused, and
// no shell ever interprets it (cmd.exe starts the .cmd files of Windows, with every argument quoted).
import path from 'node:path';

// Names of package scripts, make targets and script files that do heavy, finite work.
const TASK = /^(tests?|e2e|build|lint|type-?check|check|gate|verify|coverage|unit|integration|validate|bench)([:._-][\w:.-]*)?$/i;
const TASK_FILE = /(^|[._-])(tests?|e2e|build|lint|typecheck|check|gate|verify|coverage|bench|suite|pre-(push|commit))([._-]|$)/i;
const ENDLESS = /^(--watch(All)?(=true)?|--ui|watch|dev|serve|start)$/i;

// Options that may stand before the task of a package manager; those of the second list take a value.
const PM_FLAGS = /^(-r|--recursive|-w|--workspace-root|--workspaces|-ws|-s|--silent|--if-present|--parallel|--stream|--no-bail|--(filter|workspace|workspace-concurrency|dir|prefix|cwd|reporter)=.+)$/;
const PM_VALUES = new Set(['--filter', '-F', '--workspace', '--workspace-concurrency', '-C', '--dir', '--prefix', '--cwd', '--reporter']);

const any = () => true;
const first = (...names) => (args) => names.includes(args[0]);
const task = (args) => TASK.test(args[0] ?? '') && { task: args[0].toLowerCase(), args: args.slice(1) };
const some = (pattern) => (args) => args.filter((a) => !a.startsWith('-')).length > 0 && args.filter((a) => !a.startsWith('-')).every((a) => pattern.test(a));
const file = (pattern) => (args) => pattern.test(args[0] ?? '') && TASK_FILE.test(path.basename(args[0].replaceAll('\\', '/')).replace(pattern, ''));

function packageManager(args) {
  let i = 0;
  for (; i < args.length && args[i].startsWith('-'); i++) {
    if (PM_VALUES.has(args[i])) i++;
    else if (!PM_FLAGS.test(args[i])) return false;
  }
  const rest = args.slice(i);
  if (rest[0] === 'run' || rest[0] === 'run-script') return task(rest.slice(1));
  if (rest[0] === 'exec') return tool(rest.slice(rest[1] === '--' ? 2 : 1));
  return task(rest);
}
const runner = (args) => {
  const i = args.findIndex((a) => !['--no-install', '--no', '--yes', '-y'].includes(a));
  return i >= 0 && tool(args.slice(i));
};

const TOOLS = {
  vitest: any, jest: any, mocha: any, ava: any, tsc: any, 'vue-tsc': any, eslint: any, oxlint: any, tsup: any, rollup: any,
  playwright: first('test'), cypress: first('run'), stryker: first('run'), biome: first('check', 'ci', 'lint'),
  next: first('build'), vite: first('build'), nuxt: first('build'), astro: first('build', 'check'), webpack: (a) => a[0] !== 'serve',
  turbo: (a) => task(a[0] === 'run' ? a.slice(1) : a), nx: (a) => task(a) || first('run-many', 'affected')(a),
  supabase: (a) => a[0] === 'test' && a[1] === 'db', deno: first('test', 'check', 'lint', 'bench'),
  pytest: any, tox: any, cargo: first('test', 'build', 'check', 'clippy', 'nextest', 'bench'), go: first('test', 'build', 'vet'),
  dotnet: first('test', 'build'), swift: first('test', 'build'), flutter: first('test', 'build'),
  gradle: some(/^:?([\w-]+:)*(test|build|check|lint|assemble|connected)\w*$/), mvn: some(/^(clean|compile|test|package|verify)$/),
  make: some(TASK), just: some(TASK),
};
TOOLS.gradlew = TOOLS.gradle;
TOOLS.mvnw = TOOLS.mvn;

const PROGRAMS = {
  npm: packageManager, pnpm: packageManager, yarn: packageManager, bun: packageManager, npx: runner, bunx: runner,
  uv: (a) => a[0] === 'run' && tool(a.slice(1)),
  node: (a) => (a[0] === '--test' && { tool: '--test', args: a.slice(1) }) || file(/\.[mc]?[jt]s$/i)(a) || (/(^|[\\/])node_modules[\\/]/.test(a[0] ?? '') && tool([a[0].replace(/\.[mc]?js$/i, ''), ...a.slice(1)])),
  python: (a) => (a[0] === '-m' ? ['pytest', 'unittest'].includes(a[1]) && { tool: a[1], args: a.slice(2) } : file(/\.py$/i)(a)),
};
PROGRAMS.python3 = PROGRAMS.python;
PROGRAMS.py = PROGRAMS.python;

const programName = (text) => path.basename(String(text).replaceAll('\\', '/')).replace(/\.(exe|cmd|bat)$/i, '').toLowerCase();
const known = (table, name) => (Object.hasOwn(table, name) ? table[name] : null);

// What the command runs, or something false when it is not known: { tool, args }, { task, args } or true.
function tool([name = '', ...args]) {
  const program = programName(name);
  return Boolean(known(TOOLS, program)?.(args)) && { tool: program, args };
}
const inner = ([name = '', ...args]) => known(PROGRAMS, programName(name))?.(args) || tool([name, ...args]);

// Null when the command may take a turn, else the reason why not.
export function refusal([name = '', ...args]) {
  if (args.some((a) => ENDLESS.test(a))) return 'it looks like a server or a watcher, which would keep the turn from everybody';
  if (inner([name, ...args])) return null;
  if (programName(name) === 'git') return 'git stays outside, where your guards and permission rules can see it: node turn.mjs wait && git push';
  return 'only test suites, builds, type checks and linters take turns here, each as a plain command without a shell line. Put a chain into a package script';
}

// How a command is shown and logged: "pnpm vitest", "cargo test". Never its arguments, which can hold a password.
export function label([name = '', ...args]) {
  const program = programName(name);
  const found = inner([name, ...args]);
  const what = found.task ?? (found.tool === program ? '' : found.tool) ?? '';
  const more = found === true ? path.basename((args[0] ?? '').replaceAll('\\', '/')) : what || (found && TASK.test(found.args[0] ?? '') ? found.args[0] : '');
  return `${program} ${more}`.trim();
}

// --- for the hook: is it the whole thing, or a small part that needs no turn? --------------------------------

const PART = /^(-h|--help|--version|--list|--listTests|--init|--showConfig|--print-config|--dry(-run)?|-t|--testNamePattern|-g|--grep|-k|--changed|--onlyChanged|-o|--last-?failed|--lf|--related|--findRelatedTests|--spec|--only|--staged|--test-name-pattern)(=.*)?$/;
const VALUED = /^(-c|--config|-p|--project|--reporter|--reporters|--workers|-w|--max-?workers|--min-?workers|--output-?file(\..+)?|--output|--root|--dir|--shard|--timeout|--test-?timeout|--retries|--retry|--pool|--environment|--mode|--max-warnings|--format|-f|--ext|--concurrency|--filter|-F|--parallel|--port|--tsconfig|--cache-location|--log-?level|--coverage\..+|--trace|--browser|-b|--max-old-space-size)$/i;
const SUBCOMMAND = { vitest: 'run', playwright: 'test', cypress: 'run', stryker: 'run', supabase: 'test', deno: 'test', biome: 'check', dotnet: 'test', flutter: 'test', swift: 'test' };
const WHOLE_BY_NATURE = new Set(['turbo', 'nx', 'gradle', 'gradlew', 'mvn', 'mvnw', 'next', 'vite', 'nuxt', 'astro', 'webpack', 'rollup', 'tsup', 'make', 'just', 'dotnet']);
const LIGHT_TASK = /^(check|verify|validate|bench)([:._-]|$)|[:._-](affected|changed|related|staged|smoke|quick|fast|guards?|one|file)$/;

// The words that are neither options nor the value of one.
const operands = (args) => args.filter((a, i) => !a.startsWith('-') && !VALUED.test(args[i - 1] ?? ''));

// True for a full suite, a build, a type check of a project or a linter over everything. When in doubt it is
// false: a hook that stops small commands gets switched off.
export function isWhole(words) {
  const found = !refusal(words) && inner(words);
  if (!found || found === true) return false;
  const { args } = found;
  if (args.some((a) => PART.test(a))) return false;
  const rest = operands(args);
  if (found.task) return !LIGHT_TASK.test(found.task) && (!/^(tests?|e2e|unit|integration|coverage|lint)/.test(found.task) || rest.every((a) => a === '.'));
  if (WHOLE_BY_NATURE.has(found.tool)) return true;
  if (found.tool === 'tsc' || found.tool === 'vue-tsc') return !rest.some((a) => /\.[mc]?[jt]sx?$/.test(a));
  if (found.tool === 'go') return rest.some((a) => a.endsWith('...'));
  if (found.tool === 'cargo') return rest.length === 1 && !args.some((a) => /^(-p|--package)(=|$)/.test(a));
  if (rest[0] === SUBCOMMAND[found.tool]) rest.shift();
  if (found.tool === 'supabase' && rest[0] === 'db') rest.shift();
  return rest.every((a) => a === '.' || a === './');
}
