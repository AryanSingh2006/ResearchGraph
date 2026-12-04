import { expect, type Page, test } from '@playwright/test';

/**
 * The example journey from the problem statement, start to end, as one person would click through it:
 * add a paper and a question, let the agents read, cluster and link them, reproduce the Dropout result,
 * ask "what if", then export and share. A new account every run, so it can run again on the same database.
 */
test('a researcher goes from a paper to a shared, reproduced result', async ({ page, browser }) => {
  const stamp = Date.now();

  await test.step('register and create a workspace', async () => {
    await page.goto('/register');
    await page.getByLabel('Display name').fill(`Journey Tester ${stamp}`);
    await page.getByLabel('Email').fill(`journey-${stamp}@example.com`);
    await page.getByLabel(/^Password/).fill('journey-password-1');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'New workspace' })).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill(`Dropout study ${stamp}`);
    await page.getByRole('button', { name: 'Create' }).click();
    await page.getByRole('link', { name: new RegExp(`Dropout study ${stamp}`) }).click();
    await expect(page.getByRole('button', { name: 'Add node' })).toBeVisible();
  });

  await test.step('1. add a paper and a question', async () => {
    await addNode(page, 'Paper', 'Dropout: preventing overfitting in neural networks',
      'Dropout randomly drops units of neural networks while training, which prevents overfitting.');
    await addNode(page, 'Question', 'Does dropout prevent overfitting in small neural networks?', '');
  });

  await test.step('2. the Reader summarises the paper', async () => {
    await node(page, 'Dropout: preventing overfitting').dblclick();
    const drawer = page.getByRole('complementary', { name: 'Node details' });
    await drawer.getByRole('button', { name: 'Summarise with Reader' }).click();
    await expect(drawer.getByLabel('Summary')).toHaveValue(/^Short summary of Dropout/);
    await drawer.getByRole('button', { name: 'Close node details' }).click();
  });

  await test.step('2. the Librarian clusters and the Linker suggests a link', async () => {
    await openPanelTab(page, 'Agents');
    await runTask(page, 'Cluster');
    await expect(page.locator('.react-flow').getByText('Dropout studies')).toBeVisible();
    await openPanelTab(page, 'Agents');
    await runTask(page, 'Suggest links');
    await page.getByRole('button', { name: 'Accept link' }).first().click();
    await expect(page.getByRole('button', { name: 'Accept link' })).toHaveCount(0);
  });

  // the sample opens its experiment, where the first run waits for approval
  const experiment = page.getByRole('dialog', { name: 'Dropout on two-moons' });

  await test.step('3. reproduce the Dropout result after approving the run', async () => {
    await menu(page, 'Load Dropout sample');
    await experiment.getByRole('button', { name: 'Approve' }).click();
    // the real runner trains the network here, which takes a while on a laptop
    await expect(experiment.getByRole('button', { name: /^#1.*Succeeded/ })).toBeVisible({ timeout: 180_000 });
  });

  await test.step('4. the result comes with a reproducibility card', async () => {
    const card = experiment.getByRole('region', { name: 'Reproducibility card' });
    await expect(card).toBeVisible();
    await expect(card.getByText('test_accuracy')).toBeVisible();
  });

  await test.step('5. what if: a different dropout, run again', async () => {
    const whatIf = experiment.getByRole('form', { name: 'What if' });
    await whatIf.getByLabel('dropout', { exact: true }).fill('0.2');
    await whatIf.getByRole('button', { name: 'Run with these values' }).click();
    await expect(experiment.getByRole('button', { name: /^#2.*Succeeded/ })).toBeVisible({ timeout: 180_000 });
    await experiment.getByRole('button', { name: 'Close' }).click();
  });

  await test.step('6. export as Markdown', async () => {
    await menu(page, 'Export...');
    const dialog = page.getByRole('dialog', { name: 'Export workspace' });
    await dialog.getByRole('radio', { name: /Markdown/ }).check();
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Download' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.md$/);
    // the footer button; the header's close icon has the same name
    await dialog.getByRole('button', { name: 'Close' }).last().click();
  });

  await test.step('6. share a read-only link and open it signed out', async () => {
    await menu(page, 'Share...');
    const dialog = page.getByRole('dialog', { name: 'Share workspace' });
    await dialog.getByRole('button', { name: 'Create link' }).click();
    const url = await dialog.getByLabel('Share link').inputValue();
    const stranger = await browser.newContext();
    const shared = await stranger.newPage();
    await shared.goto(url);
    await expect(shared.getByText(`Dropout study ${stamp}`).first()).toBeVisible();
    await expect(shared.locator('.react-flow__node').first()).toBeVisible();
    await stranger.close();
  });
});

function node(page: Page, title: string) {
  return page.locator('.react-flow__node').filter({ hasText: title });
}

async function addNode(page: Page, type: string, title: string, content: string) {
  await page.getByRole('button', { name: 'Add node' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a node' });
  await dialog.getByLabel('Type').selectOption({ label: type });
  await dialog.getByLabel('Title').fill(title);
  if (content) await dialog.getByLabel('Content or notes').fill(content);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(node(page, title)).toBeVisible();
}

async function openPanelTab(page: Page, tab: string) {
  const panel = page.getByRole('complementary', { name: 'Agents' });
  if (!(await panel.isVisible())) await page.getByRole('button', { name: 'Agents' }).click();
  await panel.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
}

async function runTask(page: Page, task: string) {
  const panel = page.getByRole('complementary', { name: 'Agents' });
  await panel.getByLabel('Give the team a task').selectOption({ label: task });
  await panel.getByRole('button', { name: 'Run' }).click();
}

async function menu(page: Page, item: string) {
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}
