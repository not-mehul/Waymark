import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The main flows, end to end, on a fresh install: a new trip set with the
// app's own date picker, a stay added one question at a time with the clock
// picker, and an expense split between two. The clock is pinned so the
// default dates (a fortnight out) and the calendar's month are always the same.

test.use({ timezoneId: 'UTC' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-14T10:00:00Z') });
  await page.goto('/');
});

async function noViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

async function pickDay(page: Page, field: string, day: string, nextMonth = false) {
  await page.locator(field).click();
  const picker = page.getByRole('dialog').last();
  if (nextMonth) await picker.getByRole('button', { name: 'Next month' }).click();
  await picker.getByRole('button', { name: day }).click();
  await picker.getByRole('button', { name: 'Choose' }).click();
}

async function newTrip(page: Page) {
  await page.getByRole('button', { name: 'Add trip' }).click();
  await page.getByLabel('Name').fill('Lisbon long weekend');
  await page.getByLabel('Destinations').fill('Lisbon');
  await pickDay(page, '#trip-start', 'Fri 11 Dec', true);
  await pickDay(page, '#trip-end', 'Sun 13 Dec');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.locator('#trip-title')).toHaveText('Lisbon long weekend');
}

test('a new trip, its dates from the app calendar, kept after a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Add trip' }).click();
  const form = page.getByRole('dialog', { name: 'New trip' });
  await expect(form.locator('#trip-start')).toContainText('Sat 28 Nov');
  await expect(page.getByRole('button', { name: 'Create' })).toBeDisabled();
  await page.getByLabel('Name').fill('Lisbon long weekend');

  // Nothing changes until Choose: cancelling the calendar keeps the old day.
  await page.locator('#trip-start').click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Sun 29 Nov' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Cancel' }).click();
  await expect(form.locator('#trip-start')).toContainText('Sat 28 Nov');

  // Moving the first day past the last carries the whole week with it.
  await pickDay(page, '#trip-start', 'Fri 11 Dec', true);
  await expect(form.locator('#trip-end')).toContainText('Thu 17 Dec');
  await expect(form).toContainText('7 days');

  // The last day can't go before the first.
  await page.locator('#trip-end').click();
  await expect(page.getByRole('dialog').last().getByRole('button', { name: 'Thu 10 Dec' })).toBeDisabled();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Sun 13 Dec' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Choose' }).click();
  await expect(form).toContainText('3 days');

  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.locator('#trip-title')).toHaveText('Lisbon long weekend');
  await expect(page.locator('.trip-head').getByText('11–13 Dec 2026')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Lisbon long weekend').first()).toBeVisible();
});

test('a stay, added one question at a time, lands under its days', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('button', { name: 'Add a plan' }).click();
  await page.getByRole('button', { name: 'Stay', exact: true }).click();

  // Step two needs a name before Next.
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByLabel('Name').fill('Casa do Alfama');
  await page.getByLabel('Where', { exact: true }).fill('Alfama, Lisbon');
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.locator('#plan-start')).toContainText('Fri 11 Dec');
  await pickDay(page, '#plan-end', 'Sun 13 Dec');

  // Escape (Android's Back on the web) closes the clock, not the whole sheet.
  await page.locator('#plan-from-time').click();
  await expect(page.getByRole('dialog')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeVisible();

  await page.locator('#plan-from-time').click();
  const clock = page.getByRole('dialog').last();
  await clock.getByRole('group', { name: 'Hour' }).getByRole('button', { name: '16' }).click();
  await clock.getByRole('button', { name: ':30' }).click();
  await expect(clock.getByRole('heading', { name: '16:30' })).toBeVisible();
  await clock.getByRole('button', { name: 'Choose' }).click();
  await expect(page.locator('#plan-from-time')).toContainText('16:30');
  await noViolations(page);

  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Confirmation code').fill('ALF-2291');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const timeline = page.getByRole('tabpanel', { name: 'Timeline' });
  await expect(timeline.getByRole('heading', { name: 'Friday 11 December' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /^Casa do Alfama .*2 nights/ })).toBeVisible();
  await expect(timeline.getByRole('heading', { name: 'Sunday 13 December' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /^Check out · Casa do Alfama/ })).toBeVisible();

  await timeline.getByRole('button', { name: /^Casa do Alfama/ }).click();
  await expect(page.locator('#segment-title')).toHaveText('Casa do Alfama');
  await expect(page.getByText(/Check-in 16:30 Fri 11 Dec/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy Confirmation ALF-2291' })).toBeVisible();
});

test('an expense split between two, and the payment that squares it', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('tab', { name: 'Expenses' }).click();
  await expect(page.getByRole('button', { name: 'Add an expense' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Party' }).click();
  for (const name of ['Mehul Sen', 'Asha Rao']) {
    await page.getByRole('button', { name: 'Add traveler' }).click();
    await page.getByLabel('Full name').fill(name);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }

  await page.getByRole('tab', { name: 'Expenses' }).click();
  await page.getByRole('button', { name: 'Add an expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('What').fill('Dinner at the taberna');
  await sheet.getByLabel('Amount (USD)').fill('84.50');
  await sheet.getByRole('button', { name: 'Save' }).click();

  const costs = page.getByRole('tabpanel', { name: 'Expenses' });
  await expect(costs).toContainText(/\$84\.50\s*spent together/);
  await expect(costs).toContainText('$42.25 a head');
  await expect(costs).toContainText('Asha Rao pays Mehul Sen $42.25');
  await expect(costs.getByRole('button', { name: /^Dinner at the taberna Mehul Sen paid/ })).toBeVisible();
  await noViolations(page);

  // Editing who it was for moves the whole bill onto one person.
  await costs.getByRole('button', { name: /^Dinner at the taberna/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit expense' });
  const forGroup = edit.getByRole('button', { name: 'Mehul Sen' }).last();
  await forGroup.click();
  await expect(forGroup).toHaveAttribute('aria-pressed', 'false');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(costs).toContainText('Asha Rao pays Mehul Sen $84.50');
});

test('on a wide screen a booking opens beside the timeline, and Back closes only it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Load the worked example' }).click();
  await expect(page.locator('#trip-title')).toBeVisible();
  await expect(page.getByText('Nothing open')).toBeVisible();

  const card = page.locator('.tl-card').first();
  await card.click();
  const detail = page.locator('.pane-detail');
  await expect(detail.locator('#segment-title')).toBeVisible();
  // The timeline is still there, with the open booking's card marked.
  await expect(page.locator('#trip-title')).toBeVisible();
  await expect(card).toHaveAttribute('aria-current', 'true');
  await noViolations(page);

  await detail.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('Nothing open')).toBeVisible();
  await expect(page.locator('#trip-title')).toBeVisible();
  await expect(card).not.toHaveAttribute('aria-current', 'true');
});

test('nights with nowhere to stay are named, and Add a stay fills them', async ({ page }) => {
  await page.getByRole('button', { name: 'Load the worked example' }).click();
  const timeline = page.getByRole('tabpanel', { name: 'Timeline' });
  await timeline
    .getByRole('button', { name: /The Bloomsbury Rooms/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Remove booking' }).click();

  await expect(timeline.getByText('Nowhere to stay · 4 nights')).toBeVisible();
  await expect(timeline.getByText(/^London, .*no stay is booked for these nights/)).toBeVisible();
  await timeline.getByRole('button', { name: 'Add a stay' }).click();

  // The city and the nights are already answered.
  const sheet = page.getByRole('dialog');
  await expect(sheet.locator('#plan-where')).toHaveValue('London');
  await sheet.locator('#plan-title').fill('The Bloomsbury Rooms');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(sheet.locator('#plan-start')).toBeVisible();
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: /^Add$/ }).click();

  // Every one of those nights is now covered: the row is gone.
  await expect(timeline.getByText(/Nowhere to stay/)).toHaveCount(0);
});

test('a booking’s price goes to costs, split by shares, and a payment back squares it', async ({ page }) => {
  await page.getByRole('button', { name: 'Load the worked example' }).click();
  const timeline = page.getByRole('tabpanel', { name: 'Timeline' });
  await timeline
    .getByRole('button', { name: /The Bloomsbury Rooms/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Edit booking' }).click();
  await page.locator('#edit-phone').fill('+44 20 7946 0000');
  await page.locator('#edit-website').fill('bloomsbury.example/manage');
  await page.locator('#edit-price').fill('540');
  await page.locator('#edit-price-currency').fill('USD');
  await page.getByRole('button', { name: 'Save' }).click();

  // The booking can be reached outside Waymark, and costs what it cost.
  await expect(page.getByRole('button', { name: /Call/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Website/ })).toContainText('bloomsbury.example/manage');
  await expect(page.getByRole('button', { name: /Open in maps/ })).toBeVisible();
  await page.getByRole('button', { name: /^Expense$/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.locator('#expense-amount')).toHaveValue('540.00');
  await sheet.getByRole('radio', { name: 'Shares' }).click();
  await sheet.getByLabel('Mara').fill('2');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /In expenses/ })).toBeVisible();

  await page.getByRole('button', { name: /^Back/ }).first().click();
  await page.getByRole('tab', { name: 'Expenses' }).click();
  const costs = page.getByRole('tabpanel', { name: 'Expenses' });
  await expect(costs.getByText('Julian pays Mara')).toBeVisible();
  await expect(costs.getByText('$180.00').first()).toBeVisible();
  await costs.getByRole('button', { name: /Mark as paid/ }).click();
  await expect(costs.getByText('Everyone has paid their share.')).toBeVisible();
  await expect(costs.getByText('Julian paid Mara back')).toBeVisible();
  await noViolations(page);
});

test('a calendar file’s bookings are ticked and added to the trip they fall in, once', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('button', { name: 'Back' }).click();
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'SUMMARY:BA500 London Heathrow (LHR) to Lisbon (LIS)',
    'DTSTART:20261211T081500Z',
    'DTEND:20261211T110000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Hotel Lisboa Plaza',
    'DTSTART;VALUE=DATE:20261211',
    'DTEND;VALUE=DATE:20261213',
    'LOCATION:Lisbon\\, Portugal',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Feast day',
    'DTSTART;VALUE=DATE:20261208',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  const openCalendar = () =>
    page.locator('input[type=file][hidden]').setInputFiles({
      name: 'booking.ics',
      mimeType: 'text/calendar',
      buffer: Buffer.from(ics)
    });

  await openCalendar();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: '2 bookings' })).toBeVisible();
  await expect(page.getByText('One all-day event had nothing to book')).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Lisbon long weekend/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await noViolations(page);
  await sheet.getByRole('button', { name: 'Add 2 bookings' }).click();

  const timeline = page.getByRole('tabpanel', { name: 'Timeline' });
  await expect(timeline.getByText('Hotel Lisboa Plaza').first()).toBeVisible();
  await expect(timeline.getByText(/BA500/).first()).toBeVisible();

  // The same file again adds nothing.
  await page.getByRole('button', { name: 'Back' }).click();
  await openCalendar();
  await page.getByRole('dialog').getByRole('button', { name: 'Add 2 bookings' }).click();
  await expect(page.getByText('0 bookings added. 2 were already on the trip.')).toBeVisible();
});

test('every trip, counted, from settings', async ({ page }) => {
  await page.getByRole('button', { name: 'Load the worked example' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Stats' }).click();
  await expect(page.getByRole('heading', { name: 'Counted' })).toBeVisible();
  // The worked example has not begun yet.
  await expect(page.getByText(/1 trip still to come/)).toBeVisible();
  await noViolations(page);
});

test('a trip deleted from its menu goes at once, and Undo brings it back', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('#shelf-title')).toBeVisible();
  await expect(page.getByText('Deleted “Lisbon long weekend”.')).toBeVisible();
  await expect(page.locator('.trip-grid').getByText('Lisbon long weekend')).toHaveCount(0);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.trip-grid').getByText('Lisbon long weekend')).toBeVisible();
});

test('a half-filled new trip closed is discarded, and Undo opens it again as it was', async ({ page }) => {
  await page.getByRole('button', { name: 'Add trip' }).click();
  await page.getByLabel('Name').fill('Porto');
  await page.getByRole('dialog', { name: 'New trip' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Discarded your draft.')).toBeVisible();
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('dialog', { name: 'New trip' }).getByLabel('Name')).toHaveValue('Porto');
});
