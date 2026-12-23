import { expect, test } from '@playwright/test';

test('two players sign up, meet in a lobby and start', async ({ browser }) => {
  const id = Date.now().toString(36).slice(-6);
  const [host, guest] = await Promise.all([1, 2].map(async () => (await browser.newContext()).newPage()));
  for (const [page, name] of [[host, `h_${id}`], [guest, `g_${id}`]]) {
    await page.goto('/lobby');
    await signUp(page, name);
  }
  await host.getByRole('button', { name: 'Create game' }).click();
  const code = await host.locator('.plate + .sr-only').textContent();
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join game' }).click();
  for (const page of [host, guest]) await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await host.getByRole('button', { name: 'Start game' }).click();
  for (const page of [host, guest]) await expect(page).toHaveURL(/\/match/);
});

async function signUp(page, name) {
  await page.getByRole('button', { name: 'I need an account' }).click();
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Email').fill(`${name}@test.dev`);
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Create account' }).click();
}
