import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// style.md §3.3: bright amber is a fill, never text. On Dawn's paper it
// measures 1.8:1, and the token contrast check cannot see how a token is
// used, only which pairs exist. This reads every rule the app writes and
// refuses `color: var(--accent-bright)` outside the few decorations listed.

/** Rules whose bright amber colours an icon nobody reads: the Konami code's paper plane. */
const DECORATIONS = new Set(['.fly-by']);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(css|svelte)$/.test(entry.name) ? [path] : [];
  });
}

/** Every `selector { … }` rule with its body, from a stylesheet or a component's <style> and markup. */
function rules(text: string): { selector: string; body: string }[] {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
}

describe('Token roles', () => {
  it('no text is coloured with bright amber', () => {
    const offenders: string[] = [];
    for (const file of sources('src')) {
      const text = readFileSync(file, 'utf8');
      for (const { selector, body } of rules(text)) {
        const last = selector.split('\n').at(-1)!.trim();
        if (/(^|[;\s])color:\s*var\(--accent-bright\)/.test(body) && !DECORATIONS.has(last))
          offenders.push(`${file}: ${last}`);
      }
      for (const m of text.matchAll(/style:color=["{]?["']?var\(--accent-bright\)/g))
        offenders.push(`${file}: ${m[0]}`);
    }
    expect(offenders).toEqual([]);
  });
});
