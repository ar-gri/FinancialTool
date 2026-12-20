#!/usr/bin/env node
// Fails when a feature template uses raw UI elements instead of `app-*` components.
// See "UI component rule" in CLAUDE.md. No dependencies, so it runs before `npm ci` too.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../src/app', import.meta.url).pathname;
const UI_DIR = join(ROOT, 'ui') + sep;

// Files that may keep a raw element on purpose. Say why, so the list stays honest.
const ALLOWED = {
  // Nothing may close the lock screen, so it cannot be built on app-dialog.
  'lock/lock-screen.html': ['role="dialog"'],
  // TODO: remove once `app-file-picker` exists (listed under "Components still to create" in CLAUDE.md).
  'import/import-view.html': ['raw <input>'],
  'transactions/add-expense-dialog.html': ['raw <input>'],
  'transfer/transfer-view.html': ['raw <input>'],
};

// Tag name -> short hint shown in the error message.
const RAW_TAGS = {
  input: 'use <app-field>, <app-checkbox>, <app-radio>, <app-toggle> or a file picker component',
  select: 'use <app-field type="select">',
  textarea: 'use <app-field type="textarea">',
};

function* templateFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* templateFiles(path);
    else if (path.endsWith('.html') || (path.endsWith('.ts') && !path.endsWith('.spec.ts')))
      yield path;
  }
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function findProblems(text) {
  const problems = [];
  // A tag can span several lines, so match up to the closing `>` (attribute values may hold `>`).
  const tag = /<(button|input|select|textarea)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  for (const match of text.matchAll(tag)) {
    const [, name, attributes] = match;
    const line = lineOf(text, match.index);
    if (name === 'button') {
      if (!/(^|\s)appButton(\s|=|$)/.test(attributes))
        problems.push({ line, message: '<button> without appButton: use button[appButton]' });
    } else {
      problems.push({ line, message: `raw <${name}>: ${RAW_TAGS[name]}` });
    }
  }
  for (const match of text.matchAll(/role=["']dialog["']/g))
    problems.push({ line: lineOf(text, match.index), message: 'role="dialog": use <app-dialog>' });
  return problems;
}

let failures = 0;
for (const file of templateFiles(ROOT)) {
  if (file.startsWith(UI_DIR)) continue;
  const name = relative(ROOT, file).split(sep).join('/');
  const allowed = ALLOWED[name] ?? [];
  const text = readFileSync(file, 'utf8');
  // In .ts files only the inline `template:` strings matter; selectors like 'input, textarea' do not.
  const source = file.endsWith('.ts') ? (text.match(/template:\s*`[^`]*`/g) ?? []).join('\n') : text;
  if (!source) continue;
  for (const { line, message } of findProblems(source)) {
    if (allowed.some((snippet) => message.includes(snippet))) continue;
    failures++;
    console.error(`src/app/${name}${file.endsWith('.ts') ? '' : `:${line}`}: ${message}`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} raw UI element(s) outside src/app/ui/. See CLAUDE.md "UI component rule".`);
  process.exit(1);
}
console.log('check-raw-ui: ok');
