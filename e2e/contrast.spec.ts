import { expect, test, type Page } from '@playwright/test';

// Contrast as rendered (style.md §3.3, §15). The token check in `dusk-dawn
// check` passes pairs of tokens; this reads what each piece of text is
// actually drawn with (getComputedStyle), composites every translucent
// background under it down to the page, and holds it to WCAG AA: 4.5:1, or
// 3:1 for large text. The page's own background is a gradient, so text is
// measured against all three of its stops and the worst one counts.
// Disabled controls are exempt, as WCAG has it.

test.use({ timezoneId: 'Europe/London' });

interface Failure {
  where: string;
  text: string;
  ratio: number;
  needs: number;
}

/** Runs in the page: every visible text element that falls short. */
function failures(): Failure[] {
  type RGBA = [number, number, number, number];
  const probe = document.createElement('canvas').getContext('2d')!;
  const parse = (value: string): RGBA => {
    // Any CSS colour, through the canvas, to sRGB bytes.
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000';
    probe.fillStyle = value;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!, a! / 255];
  };
  probe.canvas.width = probe.canvas.height = 1;
  const over = (top: RGBA, under: RGBA): RGBA => {
    const a = top[3];
    return [
      top[0] * a + under[0] * (1 - a),
      top[1] * a + under[1] * (1 - a),
      top[2] * a + under[2] * (1 - a),
      1
    ];
  };
  const luminance = ([r, g, b]: RGBA) => {
    const lin = (c: number) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const ratio = (a: RGBA, b: RGBA) => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };

  const root = getComputedStyle(document.documentElement);
  const page = ['--bg-grad-top', '--bg-grad-mid', '--bg-grad-bot'].map((v) =>
    parse(root.getPropertyValue(v).trim())
  );

  /** The backgrounds under an element, innermost first, down to the first opaque one. */
  function layers(el: Element): RGBA[] | null {
    const found: RGBA[] = [];
    for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
      const style = getComputedStyle(at);
      // A picture under the text (a map, a photo) is not ours to measure.
      if (style.backgroundImage !== 'none' && !style.backgroundImage.includes('gradient')) return null;
      const colour = parse(style.backgroundColor);
      if (colour[3] > 0) found.push(colour);
      if (colour[3] >= 1) return found;
      // A dialog's card is drawn over the dimmed page: measure against the card alone.
      if (at.tagName === 'DIALOG') return found.length ? found : null;
    }
    return found;
  }

  const opacityOf = (el: Element) => {
    let o = 1;
    for (let at: Element | null = el; at; at = at.parentElement) o *= Number(getComputedStyle(at).opacity);
    return o;
  };

  const out: Failure[] = [];
  const seen = new Set<Element>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || seen.has(el) || !node.textContent?.trim()) continue;
    seen.add(el);
    if (el.closest('[aria-hidden="true"], :disabled, [aria-disabled="true"], script, style, noscript'))
      continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    const style = getComputedStyle(el);
    // Screen-reader-only text.
    if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') continue;
    const under = layers(el);
    if (!under) continue;
    const fg = parse(style.color);
    fg[3] *= opacityOf(el);
    const size = parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    const needs = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    const opaque = under.length > 0 && under[under.length - 1]![3] >= 1;
    const bases = opaque ? [under[under.length - 1]!] : page;
    const stack = opaque ? under.slice(0, -1) : under;
    let worst = Infinity;
    for (const base of bases) {
      let bg = base;
      for (const layer of [...stack].reverse()) bg = over(layer, bg);
      worst = Math.min(worst, ratio(over(fg, bg), bg));
    }
    if (worst < needs - 0.005) {
      const id = el.id ? `#${el.id}` : '';
      const cls =
        typeof el.className === 'string' && el.className
          ? `.${el.className.trim().split(/\s+/).join('.')}`
          : '';
      out.push({
        where: `${el.tagName.toLowerCase()}${id}${cls}`,
        text: node.textContent.trim().slice(0, 40),
        ratio: Math.round(worst * 100) / 100,
        needs
      });
    }
  }
  return out;
}

async function holdsContrast(page: Page, screen: string) {
  await page.evaluate(() => document.fonts.ready);
  // Let anything fading in finish first (the timeline staggers its rows in);
  // only the loading indicator turns for ever.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity)
  );
  const found = await page.evaluate(failures);
  expect(found.map((f) => `${screen}: ${f.where} "${f.text}" ${f.ratio}:1 (needs ${f.needs})`)).toEqual([]);
}

for (const theme of ['DUSK', 'DAWN'] as const) {
  test.describe(theme, () => {
    test.beforeEach(async ({ page }) => {
      await page.clock.install({ time: new Date('2026-05-24T09:00:00Z') });
      await page.addInitScript((t) => localStorage.setItem('waymark.theme', t), theme);
      await page.goto('/');
    });

    test('every main screen holds AA contrast as drawn', async ({ page }) => {
      await holdsContrast(page, 'empty shelf');
      await page.getByRole('button', { name: 'Load the worked example' }).click();
      await expect(page.locator('#trip-title')).toBeVisible();
      await holdsContrast(page, 'timeline');
      for (const name of ['Ideas', 'Party', 'Expenses']) {
        await page.getByRole('tab', { name }).click();
        await holdsContrast(page, name);
      }
      await page.getByRole('button', { name: 'More' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await holdsContrast(page, 'trip menu');
      await page.keyboard.press('Escape');
      await page.getByRole('tab', { name: 'Timeline' }).click();
      await page.locator('.tl-card').first().click();
      await expect(page.locator('#segment-title')).toBeVisible();
      await holdsContrast(page, 'booking');
      await page.getByRole('button', { name: 'Edit booking' }).click();
      await holdsContrast(page, 'edit booking');
      await page.getByRole('button', { name: 'Cancel' }).first().click();
      await page.getByRole('button', { name: /^Back/ }).first().click();
      for (const [chip, title] of [
        ['Numbers', '#numbers-title'],
        ['Details', '#notes-title']
      ] as const) {
        await page.getByRole('button', { name: 'More' }).click();
        await page
          .getByRole('list', { name: 'More of this trip' })
          .getByRole('button', { name: chip })
          .click();
        await expect(page.locator(title)).toBeVisible();
        await holdsContrast(page, title);
        await page.getByRole('button', { name: /^Back/ }).first().click();
        await expect(page.locator('#trip-title')).toBeVisible();
      }
      await page.getByRole('button', { name: 'Back to trips' }).click();
      await expect(page.locator('.trip-card')).toBeVisible();
      await holdsContrast(page, 'shelf');
    });

    test('the two panes on a wide screen, with a booking open', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole('button', { name: 'Load the worked example' }).click();
      await page.locator('.tl-card').first().click();
      await expect(page.locator('.pane-detail #segment-title')).toBeVisible();
      await holdsContrast(page, 'two panes');
    });
  });
}
