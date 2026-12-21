#!/usr/bin/env node
// Builds the Anthropic directory edition of each plugin: directory/<name>/.
//
// Why: the plugin directory refuses, for publishers that are not Verified organizations,
//  - any file that is not Markdown, text, JSON, YAML or a PNG/JPEG/GIF/WebP/ICO image (2026-11-12), and
//  - any text with commands (2026-12): install steps, shell and download commands, package manager names,
//    variables such as $TOKEN, names of settings, credentials or agent-instruction files, hook names, CLI
//    options, character codes and code that looks like a web address. The check matches words.
// Both test-gate and pgtap-rls are about running test suites, so their full SKILL.md and references are full
// of commands. The directory edition is therefore a hand-written prose edition kept in directory-src/<name>/
// (SKILL.md + README.md), plus the manifest and icon of plugins/<name>. The full edition stays in plugins/.
//
// Usage:
//   node scripts/build-directory.mjs            # rebuild directory/<name>/ for every plugin
//   node scripts/build-directory.mjs --check    # fail if directory/ is stale or holds text the directory refuses
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGINS = ['test-gate', 'pgtap-rls', 'vitest-speed'];

const ALLOWED_EXT = new Set(['.md', '.txt', '.json', '.yaml', '.yml', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico']);

const posix = (p) => p.split(path.sep).join('/');
// Same output on Windows checkouts (CRLF) and on a fresh clone (LF).
const lf = (text) => text.replace(/\r\n/g, '\n');

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push(posix(path.relative(base, full)));
  }
  return out.sort();
}

function buildPlugin(name, outRoot) {
  const src = path.join(ROOT, 'plugins', name);
  const lite = path.join(ROOT, 'directory-src', name);
  const out = path.join(outRoot, name);
  const write = (rel, data) => {
    const file = path.join(out, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
  };
  write('.claude-plugin/plugin.json', lf(readFileSync(path.join(src, '.claude-plugin/plugin.json'), 'utf8')));
  const icon = path.join(src, '.claude-plugin/icon.png');
  if (existsSync(icon)) write('.claude-plugin/icon.png', readFileSync(icon));
  write('README.md', lf(readFileSync(path.join(lite, 'README.md'), 'utf8')));
  write(`skills/${name}/SKILL.md`, lf(readFileSync(path.join(lite, 'SKILL.md'), 'utf8')));
  return out;
}

// Words the directory's automatic check refuses (approximation of what it reported on 2026-12-09).
const TEXT_RULES = [
  [/\b(npm|npx|pnpm|pnpx|yarn|bunx?|pip3?|pipx|uvx?|brew|apt(-get)?|winget|choco|scoop|cargo|gem)\b/i, 'package manager name'],
  [/\binstall\w*/i, 'install step'],
  [/\b(curl|wget|sudo|bash|zsh|pwsh|powershell|chmod|chown|docker|psql|iex|invoke-webrequest)\b/i, 'shell command'],
  [/\bgit\s+(clone|push|pull|checkout|commit|reset|fetch)\b/i, 'shell command'],
  [/\bnode\s+\S+\.(m?js|cjs|ts)\b/i, 'shell command'],
  [/\$[A-Za-z_{(]|%[A-Z_]{2,}%/, 'variable'],
  [/(^|\s)--[a-z]/i, 'command option'],
  [/\b(CLAUDE|AGENTS|GEMINI|OVERRIDES)\.md\b|\.cursorrules|\.claude\//i, 'agent instructions file'],
  [/\.mcp\.json|settings(\.local)?\.json|(^|[\s`'"(])\.env\b|\.npmrc|credentials\.json|hosts\.yml|id_rsa/i, 'settings or credentials file'],
  [/\b(SessionStart|SessionEnd|PreToolUse|PostToolUse|UserPromptSubmit|PreCompact|SubagentStop|Stop hook)\b/, 'hook name'],
  [/allowedTools|allowed-tools|user_config/i, 'Claude Code option'],
  [/&#x?[0-9a-f]+;|\\u[0-9a-f]{4}|%[0-9A-F]{2}/i, 'character code'],
  [/\b[A-Za-z_]\w*\.[A-Za-z_]\w*\(|\bwindow\.\w/, 'code that looks like an address'],
];
const URL_RULE = /https?:\/\/|\bwww\./i;
// Web addresses may stay only in the top-level README and the manifest's link fields.
const URL_OK = new Set(['README.md', '.claude-plugin/plugin.json']);

function textProblems(rel, text) {
  const problems = [];
  // In the README, check only the text of links, not their targets.
  const body = rel === 'README.md' ? text.replace(/\]\([^)\s]+\)/g, ']()') : text;
  body.split('\n').forEach((line, i) => {
    for (const [re, what] of TEXT_RULES) if (re.test(line)) problems.push(`${rel}:${i + 1}: ${what}: ${line.trim().slice(0, 100)}`);
    if (!URL_OK.has(rel) && URL_RULE.test(line)) problems.push(`${rel}:${i + 1}: web address`);
    if (/\]\([^)]*\s[^)]*\)/.test(line)) problems.push(`${rel}:${i + 1}: link target with a space`);
  });
  return problems;
}

// Mirrors the directory's file and text rules for non-Verified publishers.
function policyProblems(dir) {
  const problems = [];
  for (const rel of walk(dir)) {
    const ext = path.posix.extname(rel).toLowerCase();
    const buf = readFileSync(path.join(dir, rel));
    if (!ALLOWED_EXT.has(ext)) problems.push(`${rel}: type ${ext || '(none)'} not allowed`);
    if (/[:\\]/.test(rel)) problems.push(`${rel}: path has : or \\`);
    if (IMAGE_EXT.has(ext)) continue;
    if (buf.subarray(0, 2).toString() === '#!') problems.push(`${rel}: starts with #!`);
    if (buf.includes(0)) problems.push(`${rel}: NUL byte`);
    if (!Buffer.from(buf.toString('utf8'), 'utf8').equals(buf)) problems.push(`${rel}: not valid UTF-8`);
    if (rel.startsWith('.claude-plugin/') && rel !== '.claude-plugin/plugin.json') problems.push(`${rel}: unexpected .claude-plugin file`);
    let text = buf.toString('utf8');
    if (rel === '.claude-plugin/plugin.json') {
      // Link fields may hold addresses; check the rest of the manifest.
      const manifest = JSON.parse(text);
      for (const k of ['homepage', 'repository', 'documentationUrl', 'supportUrl', 'privacyPolicyUrl', 'termsOfServiceUrl']) delete manifest[k];
      text = JSON.stringify(manifest, null, 2);
      if (URL_RULE.test(text)) problems.push(`${rel}: web address outside the link fields`);
    }
    problems.push(...textProblems(rel, text));
  }
  return problems;
}

function sameTree(a, b) {
  const fa = walk(a);
  const fb = walk(b);
  if (fa.join('\n') !== fb.join('\n')) return false;
  return fa.every((rel) => readFileSync(path.join(a, rel)).equals(readFileSync(path.join(b, rel))));
}

const check = process.argv.includes('--check');
const target = path.join(ROOT, 'directory');
let failed = false;

if (check) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'dir-edition-'));
  for (const name of PLUGINS) {
    const built = buildPlugin(name, tmp);
    const committed = path.join(target, name);
    if (!existsSync(committed) || !sameTree(built, committed)) {
      console.error(`directory/${name} is stale: run node scripts/build-directory.mjs`);
      failed = true;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
} else {
  for (const name of PLUGINS) {
    rmSync(path.join(target, name), { recursive: true, force: true });
    buildPlugin(name, target);
    console.log(`built directory/${name}`);
  }
}

for (const name of PLUGINS) {
  const dir = path.join(target, name);
  if (!existsSync(dir)) continue;
  const problems = policyProblems(dir);
  for (const p of problems) console.error(`directory/${name}/${p}`);
  if (problems.length) failed = true;
}
process.exit(failed ? 1 : 0);
