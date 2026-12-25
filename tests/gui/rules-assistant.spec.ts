import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/read-only-supabase';

// The input is controlled by React: typing only counts once the page is hydrated.
const typeFirstQuestion = (page: Page, question: string) =>
  expect(async () => {
    const input = page.getByPlaceholder('Stel een vraag over hockeyregels...');
    await input.fill('');
    await input.fill(question);
    await expect(page.getByRole('button', { name: 'Vraag versturen' })).toBeEnabled({ timeout: 500 });
  }).toPass();

test('uses Belgian rules and starts a new question without old history', async ({ page }) => {
  const requests: { history: unknown[] }[] = [];
  await page.route('**/functions/v1/rules-chat', async route => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: {
      answer: 'Een groene kaart duurt twee minuten.',
      variant: 'indoor',
      source_docs: [],
    } });
  });
  await page.goto('/sportief/regels-assistent');
  const input = page.getByPlaceholder('Stel een vraag over hockeyregels...');
  await typeFirstQuestion(page, 'Hoe lang duurt een groene kaart?');
  await page.getByRole('button', { name: 'Vraag versturen' }).click();
  await expect(page.getByText('Een groene kaart duurt twee minuten.', { exact: true })).toBeVisible();
  expect(requests[0].history).toEqual([]);
  await input.fill('En bij outdoor?');
  await page.getByRole('button', { name: 'Vraag versturen' }).click();
  await expect(page.getByRole('button', { name: 'Nieuwe vraag' })).toBeEnabled();
  expect(requests[1].history).toEqual([
    { role: 'user', content: 'Hoe lang duurt een groene kaart?' },
    { role: 'assistant', content: 'Een groene kaart duurt twee minuten.' },
  ]);
  await page.getByRole('button', { name: 'Nieuwe vraag' }).click();
  await input.fill('Wat is een strafcorner?');
  await page.getByRole('button', { name: 'Vraag versturen' }).click();
  await expect(page.getByText('Een groene kaart duurt twee minuten.', { exact: true })).toBeVisible();
  expect(requests[2].history).toEqual([]);
});

test('explains the limit and keeps the question when a visitor asks too much', async ({ page }) => {
  await page.route('**/functions/v1/rules-chat', route =>
    route.fulfill({ status: 429, json: { error: 'rate_limited' } }));
  await page.goto('/sportief/regels-assistent');
  const input = page.getByPlaceholder('Stel een vraag over hockeyregels...');
  await typeFirstQuestion(page, 'Wat is een strafcorner?');
  await page.getByRole('button', { name: 'Vraag versturen' }).click();
  await expect(page.getByText('Je hebt even te veel vragen gesteld. Probeer het over enkele minuten opnieuw.', { exact: true })).toBeVisible();
  await expect(input).toHaveValue('Wat is een strafcorner?');
});

test('says to come back tomorrow when the daily total is reached', async ({ page }) => {
  await page.route('**/functions/v1/rules-chat', route =>
    route.fulfill({ status: 429, json: { error: 'daily_limit' } }));
  await page.goto('/sportief/regels-assistent');
  await typeFirstQuestion(page, 'Wat is een strafcorner?');
  await page.getByRole('button', { name: 'Vraag versturen' }).click();
  await expect(page.getByText('De regelsassistent heeft vandaag het maximale aantal vragen beantwoord. Probeer het morgen opnieuw.', { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('Stel een vraag over hockeyregels...')).toHaveValue('Wat is een strafcorner?');
});
