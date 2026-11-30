import { expect, test, type Page } from '@playwright/test';

// Trip files are other people's text. The ones the November 2026 audit made
// by hand: each opens to something that works, or to a sheet that says why.

test.use({ timezoneId: 'UTC' });

const DAY = Date.UTC(2026, 11, 11);
const archive = (trips: unknown[]) =>
  JSON.stringify({
    format: 'waymark',
    version: 1,
    exportedAt: 0,
    travelers: [{ id: 'p1', fullName: 'Ann Lee' }],
    trips
  });
const trip = (fields: Record<string, unknown>) => ({
  id: 't1',
  name: 'Lisbon',
  start: DAY,
  end: DAY + 86_400_000,
  homeZone: 'UTC',
  party: ['p1'],
  ...fields
});
const visit = (id: string, start: number, end: number) => ({
  id,
  kind: 'EXPERIENCE',
  start,
  end,
  name: `Visit ${id}`,
  origin: { name: 'Gulbenkian', zone: 'Europe/Lisbon' }
});

async function open(page: Page, text: string) {
  await page.goto('/');
  await page.locator('input[type=file][hidden]').setInputFiles({
    name: 'trip.waymark.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text)
  });
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-14T10:00:00Z') });
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('a booking at an impossible time is left out, and the trip opens', async ({ page }) => {
  await open(
    page,
    archive([trip({ segments: [visit('bad', 9e15, 9e15 + 1), visit('ok', DAY + 36e5, DAY + 72e5)] })])
  );
  await expect(page.getByRole('dialog')).toContainText('1 booking');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#trip-title')).toHaveText('Lisbon');
  await expect(page.getByRole('tabpanel', { name: 'Timeline' })).toContainText('Visit ok');
});

test('a file naming one trip twice opens it once', async ({ page }) => {
  await open(page, archive([trip({ name: 'First' }), trip({ name: 'Second' })]));
  await expect(page.getByRole('dialog')).toContainText('Second');
});

test('a file with no readable dates says so', async ({ page }) => {
  await open(page, archive([trip({ start: 9e15, end: 9e15 })]));
  await expect(page.getByRole('dialog')).toContainText('Nothing to open');
});

test('a web page passed off as a ticket is not kept', async ({ page, context }) => {
  const html = Buffer.from('<script>document.title="ran"</script>').toString('base64');
  await open(
    page,
    archive([trip({ documents: [{ id: 'd1', mime: 'text/html', name: 'ticket.html', data: html }] })])
  );
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('list', { name: 'More of this trip' })
    .getByRole('button', { name: 'Details' })
    .click();
  await expect(page.locator('#notes-title')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show ticket.html' })).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);
});
