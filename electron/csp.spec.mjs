import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../src/index.prod.html', import.meta.url), 'utf8');
const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';
const directives = new Map(
  csp
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .filter(([name]) => name)
    .map(([name, ...values]) => [name, values]),
);

// Sync and the bank API run in the main process (Electron) or through CapacitorHttp (Android),
// so the page itself never needs a remote origin.
describe('Content-Security-Policy of the production index.html', () => {
  it('is present', () => {
    expect(csp).not.toBe('');
  });

  it('allows scripts only from the app itself', () => {
    expect(directives.get('script-src')).toEqual(["'self'"]);
  });

  it('lists only keyword sources, data: and blob: in every directive', () => {
    const sources = [...directives.values()].flat();
    const other = sources.filter((s) => !/^('[a-z-]+'|data:|blob:)$/.test(s));
    expect(other).toEqual([]);
  });

  it('is still the index file the production build uses', () => {
    const angular = readFileSync(new URL('../angular.json', import.meta.url), 'utf8');
    expect(angular).toContain('"input": "src/index.prod.html", "output": "index.html"');
  });

  it('denies everything not listed', () => {
    expect(directives.get('default-src')).toEqual(["'none'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('frame-src')).toEqual(["'none'"]);
  });

  it('keeps inline script out of the page', () => {
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });
});
