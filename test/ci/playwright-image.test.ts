import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The screenshot references are drawn in the Playwright container named in
// build.yml. Its browser has to be the one @playwright/test drives: a
// version apart and the run fails, or worse, renders differently and every
// reference is redrawn. Bump the two together.

describe('The screenshot job', () => {
  it('runs in the Playwright image of the installed @playwright/test', () => {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
      packages: Record<string, { version: string }>;
    };
    const installed = lock.packages['node_modules/@playwright/test']!.version;
    const workflow = readFileSync('.github/workflows/build.yml', 'utf8');
    const image = /mcr\.microsoft\.com\/playwright:v([\d.]+)-/.exec(workflow)?.[1];
    expect(image).toBe(installed);
  });
});
