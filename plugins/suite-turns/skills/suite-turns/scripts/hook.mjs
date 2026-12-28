#!/usr/bin/env node
// PreToolUse hook: stops a full suite, a build or a whole-project check that an agent starts outside the
// queue, and answers with the command to use instead. Everything else passes without a word.
//
// Claude Code and Codex send { tool_name, tool_input: { command } } on stdin and read the JSON answer.
// Other agents can import outsideQueue() from their own plugin or guard.
//
// It reads the text of the command, so it is a reminder that cannot be forgotten, not a security boundary:
// a suite started from inside a script is not seen. SUITE_TURNS_HOOK=off in the environment of the agent
// switches it off. An error in here never stops a command.
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isWhole, label } from './heavy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)).replaceAll('\\', '/');
const quoted = (text) => (/^[\w@%+=:,./\\~-]+$/.test(text) ? text : `"${text}"`);
export const TURN = `node ${quoted(`${here}/turn.mjs`)}`;

const KEYWORD = /^(if|then|elif|else|while|until|do|time|exec|command|nohup|!|\{|&|\.)$/;
const ASSIGNMENT = /^(\$?[A-Za-z_][\w:]*\+?=.*|\$[A-Za-z_][\w:]*)$/;
const SHELL = /^(ba|z|da|k)?sh$|^(pwsh|powershell|cmd)$/i;
const SHELL_COMMAND = /^(-[a-z]*c|-command|\/c)$/i;

// The simple commands of a shell line, each as its words. Quotes are taken off; what stands in quotes, in a
// here-document or in a comment never counts as a command.
export function commandsOf(text, powershell = false) {
  const source = String(text).replace(/<<-?\s*(["']?)([\w.-]+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\s*(\n|$|\)))/g, '$3').replace(powershell ? /`\r?\n/g : /\\\r?\n/g, ' ');
  const commands = [];
  let words = [];
  let word = null;
  const endWord = () => { if (word !== null) words.push(word); word = null; };
  const endCommand = () => { endWord(); if (words.length) commands.push(words); words = []; };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"' || c === "'") {
      let end = i + 1;
      while (end < source.length && source[end] !== c) end += c === '"' && source[end] === (powershell ? '`' : '\\') ? 2 : 1;
      word = (word ?? '') + source.slice(i + 1, end);
      i = end;
    } else if (c === '#' && word === null) {
      while (i + 1 < source.length && source[i + 1] !== '\n') i++;
    } else if (c === '>' || c === '<') {
      // A redirection: its file is not an argument. 2>&1 and >&2 have no file.
      if (/^\d$/.test(word ?? '') || word === '&') word = null;
      endWord();
      const rest = /^[<>]*(&\d|&-)?/.exec(source.slice(i))[0];
      i += rest.length - 1;
      if (!rest.includes('&')) i += /^\s*("[^"]*"|'[^']*'|[^\s;|&()]*)/.exec(source.slice(i + 1))[0].length;
    } else if (/[;|&\n()]/.test(c) || (powershell && /[{}]/.test(c))) endCommand();
    else if (/\s/.test(c)) endWord();
    else word = (word ?? '') + c;
  }
  endCommand();
  return commands;
}

const nameOf = (word = '') => path.basename(word.replaceAll('\\', '/')).replace(/\.exe$/i, '').toLowerCase();

// What stands before the command and changes nothing: if, time, VAR=x, timeout 600, env -u X...
function bare(words) {
  let w = words;
  for (let before = -1; before !== w.length;) {
    before = w.length;
    while (w.length && (KEYWORD.test(w[0]) || ASSIGNMENT.test(w[0]) || w[0] === '=')) w = w.slice(1);
    if (/^(timeout|nice|env)$/.test(w[0] ?? '')) w = w.slice(1 + Math.max(0, w.slice(1).findIndex((a, i) => !/^(-|\d)/.test(a) && !/^-[uCskn]$/.test(w[i]))));
  }
  return w;
}

// The first command that should have waited for its turn, as { words, wsl }, or null.
export function outsideQueue(text, { powershell = false, wsl = false, depth = 0 } = {}) {
  // Helpers written in the same line, as in: run() { "$@"; }; run types pnpm typecheck
  const helpers = new Set([...String(text).matchAll(/(?:^|[\s;{(])(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)\s*\{/g)].map((m) => m[1]));
  for (const words of commandsOf(text, powershell)) {
    const w = bare(words);
    const inWsl = wsl || nameOf(w[0]) === 'wsl';
    const shell = inWsl || nameOf(w[0]) === 'sudo' ? w.findIndex((a) => SHELL.test(nameOf(a))) : SHELL.test(nameOf(w[0])) ? 0 : -1;
    const flag = shell < 0 ? -1 : w.findIndex((a, i) => i > shell && SHELL_COMMAND.test(a));
    if (flag > 0) {
      const found = depth < 3 && outsideQueue(w.slice(flag + 1).join(' '), { powershell: /^(pwsh|powershell)$/.test(nameOf(w[shell])), wsl: inWsl, depth: depth + 1 });
      if (found) return found;
      continue;
    }
    // A helper or a script that is given the command: it stands after a few words of its own.
    const passed = shell >= 0 || helpers.has(w[0]) || inWsl;
    for (let i = 0; i < (passed ? Math.min(w.length, 7) : 1); i++) {
      if (nameOf(w[i + 1]) === 'turn.mjs') break;
      if (isWhole(w.slice(i))) return { words: w.slice(i), wsl: inWsl };
    }
  }
  return null;
}

export function advice({ words, wsl }) {
  const turn = wsl ? TURN.replace(/([A-Za-z]):\//, (_, drive) => `/mnt/${drive.toLowerCase()}/`) : TURN;
  return `suite-turns: "${words.join(' ').slice(0, 160)}" is a full suite, a build or a whole-project check, and other agents share this computer. `
    + `Run it in its turn, in the background or with your longest time limit: ${turn} -- ${words.map(quoted).join(' ').slice(0, 400)}\n`
    + 'It waits for the others and starts by itself. Keep cd, variables, pipes and redirections outside, as they were. A single test file needs no turn.';
}

export const stopped = ({ words }, cwd) => {
  try {
    const dir = process.env.SUITE_TURNS_DIR || path.join(os.homedir(), '.suite-turns');
    mkdirSync(dir, { recursive: true });
    appendFileSync(path.join(dir, 'log.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), cwd, cmd: label(words), stopped: true })}\n`);
  } catch { /* the log is only for later reading */ }
};

function main() {
  if (process.env.SUITE_TURNS_HOOK === 'off' || process.env.CI) return;
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const command = input.tool_input?.command;
  const text = Array.isArray(command) ? command.map((a) => (/\s/.test(a) ? `'${a}'` : a)).join(' ') : command;
  const found = typeof text === 'string' && outsideQueue(text, { powershell: input.tool_name === 'PowerShell' });
  if (!found) return;
  stopped(found, input.cwd);
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: advice(found) } }));
}

const isMain = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (isMain()) try { main(); } catch { /* never stop a command because of this hook */ }
