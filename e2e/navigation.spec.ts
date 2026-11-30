import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Getting around a trip (the UI review's phase 2): the add button stays
// under the thumb however far the timeline scrolls, the trip's other
// screens are one tap from its overview, the menu fits a phone screen, and
// the timeline can be one person's.

test.use({ timezoneId: 'UTC' });

async function openExample(page: Page) {
  await page.clock.install({ time: new Date('2026-11-14T10:00:00Z') });
  await page.goto('/');
  await page.getByRole('button', { name: 'Load the worked example' }).click();
  await expect(page.locator('#trip-title')).toBeVisible();
}

const inView = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return !!r && r.top >= 0 && r.bottom <= innerHeight;
  }, selector);

test('the add button is on screen at the end of a long timeline', async ({ page }) => {
  await openExample(page);
  await expect(page.locator('.tl-card').last()).toBeVisible();
  // Retried until the timeline has settled at its full height.
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
    expect(await inView(page, '.fab')).toBe(true);
    // The last booking is not under it.
    const clear = await page.evaluate(() => {
      const cards = document.querySelectorAll('.tl-card');
      const last = cards[cards.length - 1]!.getBoundingClientRect();
      return last.bottom <= document.querySelector('.fab')!.getBoundingClientRect().top;
    });
    expect(clear).toBe(true);
  }).toPass();
});

test('the add menu offers a flight, which has its own screen', async ({ page }) => {
  await openExample(page);
  await page.getByRole('button', { name: 'Add a plan' }).click();
  await page.getByRole('button', { name: 'Flight', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Add flight' })).toBeVisible();
});

test('each tab adds its own kind of thing', async ({ page }) => {
  await openExample(page);
  for (const [tab, add] of [
    ['Ideas', 'Add an idea'],
    ['Party', 'Add traveler'],
    ['Expenses', 'Add an expense']
  ] as const) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.locator('.fab')).toHaveAccessibleName(add);
  }
});

test('the trip menu opens the trip’s other screens, and the overview is the trip at a glance', async ({
  page
}) => {
  await openExample(page);
  const { violations } = await new AxeBuilder({ page }).include('.trip-hero').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('list', { name: 'More of this trip' })
    .getByRole('button', { name: 'Details' })
    .click();
  await expect(page.locator('#notes-title')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#trip-title')).toBeVisible();
});

test('the trip menu fits a phone screen', async ({ page }) => {
  await openExample(page);
  await page.getByRole('button', { name: 'More' }).click();
  await page.waitForTimeout(400);
  const fits = await page.evaluate(() => {
    const card = document.querySelector('dialog[open] .modal-card') as HTMLElement;
    return card.scrollHeight <= card.clientHeight + 1 && card.getBoundingClientRect().height <= innerHeight;
  });
  expect(fits).toBe(true);
});

test('the timeline can be one person’s', async ({ page }) => {
  await openExample(page);
  const whose = page.getByRole('combobox', { name: 'Whose timeline' });
  await expect(whose).toContainText('Everyone');
  await expect(page.locator('.tl-card').last()).toBeVisible();
  const all = await page.locator('.tl-card').count();
  await whose.click();
  await page.getByRole('option', { name: 'Julian' }).click();
  await expect(whose).toContainText('Julian');
  await expect.poll(() => page.locator('.tl-card').count()).toBeLessThan(all);
  await whose.click();
  await page.getByRole('option', { name: 'Everyone' }).click();
  await expect(page.locator('.tl-card')).toHaveCount(all);
});
