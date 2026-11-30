import { expect, test, type Page } from '@playwright/test';

// Screenshots of the main screens, compared against the reference images in
// e2e/__screenshots__ (docs/DEVELOPMENT.md, "Screenshot tests"). Each screen
// is drawn in Dusk and Dawn at phone width; the screens that change most
// with the text size again at 200%; and the wide layouts at 1280px. The
// worked example and a pinned clock make every run the same trip on the same
// morning, a week before it starts.

type Theme = 'DUSK' | 'DAWN';
const THEMES: Theme[] = ['DUSK', 'DAWN'];

test.use({ timezoneId: 'Europe/London', locale: 'en-GB' });

async function start(page: Page, theme: Theme, { example = true } = {}) {
  await page.clock.install({ time: new Date('2026-05-24T09:00:00Z') });
  await page.addInitScript((t) => localStorage.setItem('waymark.theme', t), theme);
  await page.goto('/');
  // The station and city catalogue arrives beside the page; the notes and the
  // map's labels read from it.
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#shelf-title')).toBeVisible();
  if (!example) return;
  await page.getByRole('button', { name: 'Load the worked example' }).click();
  await expect(page.locator('#trip-title')).toBeVisible();
  await expect(page.locator('.tl-card').first()).toBeVisible();
}

/** Once the fonts are in and the page has stopped moving. */
async function shot(page: Page, name: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot(`${name}.png`, {
    fullPage,
    ...(fullPage ? { stylePath: ['e2e/visual.css', 'e2e/visual-full.css'] } : {})
  });
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const more = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('list', { name: 'More of this trip' })
    .getByRole('button', { name, exact: true })
    .click();
};
const back = (page: Page) => page.getByRole('button', { name: /^Back/ }).first().click();

for (const theme of THEMES) {
  test.describe(`${theme} at phone width`, () => {
    test('the shelf, empty and with a trip', async ({ page }) => {
      await start(page, theme, { example: false });
      await shot(page, `${theme}-phone-shelf-empty`);
      await page.getByRole('button', { name: 'Load the worked example' }).click();
      await expect(page.locator('#trip-title')).toBeVisible();
      await page.getByRole('button', { name: 'Back to trips' }).click();
      await expect(page.locator('.trip-card')).toBeVisible();
      await shot(page, `${theme}-phone-shelf`);
      await page.getByRole('button', { name: 'Settings' }).click();
      await expect(page.locator('#settings-title')).toBeVisible();
      await shot(page, `${theme}-phone-settings`, true);
    });

    test('a trip: its tabs and its menu', async ({ page }) => {
      await start(page, theme);
      await shot(page, `${theme}-phone-timeline`, true);
      await tab(page, 'Ideas');
      await shot(page, `${theme}-phone-ideas`);
      await tab(page, 'Party');
      await shot(page, `${theme}-phone-party`);
      await tab(page, 'Expenses');
      await shot(page, `${theme}-phone-costs`);
      await page.getByRole('button', { name: 'More' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shot(page, `${theme}-phone-trip-menu`);
    });

    test('a booking, its edit form and adding a flight', async ({ page }) => {
      await start(page, theme);
      await page.locator('.tl-card').first().click();
      await expect(page.locator('#segment-title')).toBeVisible();
      await shot(page, `${theme}-phone-booking`, true);
      await page.getByRole('button', { name: 'Edit booking' }).click();
      await shot(page, `${theme}-phone-edit-booking`);
      await page.getByRole('button', { name: 'Cancel' }).first().click();
      await back(page);
      await expect(page.locator('#trip-title')).toBeVisible();
      await page.getByRole('button', { name: 'Add a plan' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shot(page, `${theme}-phone-add-plan`);
      await page.getByRole('button', { name: 'Flight', exact: true }).click();
      await expect(page.locator('#add-flight-title')).toBeVisible();
      await shot(page, `${theme}-phone-add-flight`);
    });

    test('dialogs: a date, a code shown large, a traveler, reminders and a place', async ({ page }) => {
      await start(page, theme);
      await page.locator('.tl-card').first().click();
      await page.getByRole('button', { name: 'Show K7QH2P large' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shot(page, `${theme}-phone-reference-large`);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Edit booking' }).click();
      await page.locator('#edit-start-date').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shot(page, `${theme}-phone-date-picker`);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Cancel' }).first().click();
      await back(page);
      await tab(page, 'Party');
      await page
        .getByRole('button', { name: /^Edit / })
        .first()
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shot(page, `${theme}-phone-traveler`);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('button', { name: /Reminders/ }).click();
      await shot(page, `${theme}-phone-reminders`);
      await page.keyboard.press('Escape');
      await tab(page, 'Timeline');
      await page.getByRole('button', { name: 'Add a plan' }).click();
      await page.getByRole('button', { name: 'Stay', exact: true }).click();
      await page.getByLabel('Name').fill('Casa do Alfama');
      await page.getByLabel('Where', { exact: true }).fill('Alfama, Lisbon');
      await page.locator('#modal-title').click();
      await expect(page.getByRole('combobox', { name: 'Where: place' })).toBeVisible();
      await shot(page, `${theme}-phone-add-plan-place`);
    });

    test('the screens off the overview', async ({ page }) => {
      await start(page, theme);
      await more(page, 'Numbers');
      await shot(page, `${theme}-phone-numbers`, true);
      await back(page);
      await more(page, 'Details');
      await expect(page.locator('#notes-title')).toBeVisible();
      await shot(page, `${theme}-phone-notes`);
      await back(page);
      await more(page, 'Map');
      await expect(page.locator('.world-map canvas')).toBeVisible();
      await shot(page, `${theme}-phone-map`);
      await page.getByRole('button', { name: 'Show as a list' }).click();
      await shot(page, `${theme}-phone-map-list`);
    });
  });

  test.describe(`${theme} at 1280px`, () => {
    test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

    test('two panes, the shelf grid and the map', async ({ page }) => {
      await start(page, theme);
      await shot(page, `${theme}-wide-trip`);
      await page.locator('.tl-card').first().click();
      await expect(page.locator('.pane-detail #segment-title')).toBeVisible();
      await shot(page, `${theme}-wide-booking`);
      await more(page, 'Map');
      await expect(page.locator('.world-map canvas')).toBeVisible();
      await shot(page, `${theme}-wide-map`);
      await back(page);
      await page.getByRole('button', { name: 'Back to trips' }).click();
      await expect(page.locator('.trip-card')).toBeVisible();
      await shot(page, `${theme}-wide-shelf`);
    });
  });
}

test.describe('DUSK at 200% text', () => {
  test('the timeline, a booking and the costs', async ({ page }) => {
    await start(page, 'DUSK');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await shot(page, 'DUSK-text200-timeline', true);
    await page.locator('.tl-card').first().click();
    await expect(page.locator('#segment-title')).toBeVisible();
    await shot(page, 'DUSK-text200-booking', true);
    await back(page);
    await tab(page, 'Expenses');
    await shot(page, 'DUSK-text200-costs');
  });
});
