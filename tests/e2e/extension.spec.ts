import { expect, test, chromium, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const extensionPath = resolve('dist');

let server: Server;
let origin = '';

test.beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/v1/chat/completions' && request.method === 'POST') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { content: 'Polished by Cerberus' } }] }));
      return;
    }

    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<!doctype html>
      <html lang="en">
        <title>Cerberus E2E fixture</title>
        <h1>Cerberus E2E fixture</h1>
        <label>Input <input id="input" value="rough input text" /></label>
        <label>Textarea <textarea id="textarea">rough textarea text</textarea></label>
        <div id="editable" contenteditable="true">rough editable text</div>
      </html>`);
  });

  await new Promise<void>((resolveStart) => server.listen(0, '127.0.0.1', resolveStart));
  const address = server.address();
  if (typeof address === 'object' && address) {
    origin = `http://127.0.0.1:${address.port}`;
  }
});

test.afterAll(async () => {
  await new Promise<void>((resolveStop) => server.close(() => resolveStop()));
});

async function launchExtension(): Promise<{ context: BrowserContext; extensionId: string; userDataDir: string }> {
  const userDataDir = await mkdtemp(join(tmpdir(), 'cerberus-e2e-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });

  let [worker] = context.serviceWorkers();
  if (!worker) {
    worker = await context.waitForEvent('serviceworker');
  }

  const extensionId = new URL(worker.url()).host;
  return { context, extensionId, userDataDir };
}

async function closeExtension(context: BrowserContext, userDataDir: string): Promise<void> {
  await context.close();
  await rm(userDataDir, { recursive: true, force: true });
}

async function configureProvider(context: BrowserContext, extensionId: string): Promise<void> {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await options.getByLabel('Provider URL').fill(`${origin}/v1`);
  await options.getByLabel('API token').fill('test-token');
  await options.getByLabel('Model').fill('test-model');
  await options.getByLabel('Show Cerberus on these websites').fill(`postiz.com\n*.postiz.com\n${new URL(origin).hostname}`);
  await options.getByRole('button', { name: 'Save' }).click();
  await expect(options.getByText('Settings saved.')).toBeVisible();
  await options.close();
}

async function configureVisibleSiteOnly(context: BrowserContext, extensionId: string): Promise<void> {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await options.evaluate((hostname) => new Promise<void>((resolve) => {
    chrome.storage.sync.set({
      'cerberus.settings': {
        providerUrl: '',
        model: 'gpt-4o-mini',
        writingRules: 'Improve clarity, keep the original meaning, and preserve the user\'s language.',
        timeoutMs: 20000,
        siteVisibilityRules: ['postiz.com', '*.postiz.com', hostname]
      }
    }, () => resolve());
  }), new URL(origin).hostname);
  await options.close();
}

async function rewriteSelection(page: Page, selector: string, start: number, end: number): Promise<void> {
  await page.locator(selector).focus();
  await page.locator(selector).evaluate((element, selection) => {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      element.setSelectionRange(selection.start, selection.end);
    } else {
      const range = document.createRange();
      const node = element.firstChild;
      if (!node) throw new Error('Fixture is missing a text node.');
      range.setStart(node, selection.start);
      range.setEnd(node, selection.end);
      const current = window.getSelection();
      current?.removeAllRanges();
      current?.addRange(range);
    }
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, { start, end });

  await expect(page.locator('#cerberus-ai-writer-overlay')).toBeVisible();
  await expect
    .poll(() => page.locator('#cerberus-ai-writer-overlay').evaluate((host) => ({
      label: host.shadowRoot?.querySelector('button')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      right: (host as HTMLDivElement).style.right,
      bottom: (host as HTMLDivElement).style.bottom,
      hasIcon: Boolean(host.shadowRoot?.querySelector('svg.icon'))
    })))
    .toEqual({ label: 'Cerberus Rewrite', right: '24px', bottom: '24px', hasIcon: true });
  await page.locator('#cerberus-ai-writer-overlay').evaluate((host) => host.shadowRoot?.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

test('loads unpacked extension and rewrites input, textarea, and contenteditable selections', async () => {
  const { context, extensionId, userDataDir } = await launchExtension();
  try {
    await configureProvider(context, extensionId);
    const page = await context.newPage();
    await page.goto(origin);

    await expect(page.locator('#cerberus-proof-of-life')).toHaveCount(0);
    await expect(page.locator('#cerberus-proof-of-life-page-marker')).toHaveCount(0);
    await expect.poll(() => page.locator('html').evaluate((element) => element.hasAttribute('data-cerberus-loaded'))).toBe(false);

    await rewriteSelection(page, '#input', 0, 5);
    await expect(page.locator('#input')).toHaveValue('Polished by Cerberus input text');

    await rewriteSelection(page, '#textarea', 0, 5);
    await expect(page.locator('#textarea')).toHaveValue('Polished by Cerberus textarea text');

    await rewriteSelection(page, '#editable', 0, 5);
    await expect(page.locator('#editable')).toHaveText('Polished by Cerberus editable text');
  } finally {
    await closeExtension(context, userDataDir);
  }
});

test('options page saves, tests, and resets provider settings', async () => {
  const { context, extensionId, userDataDir } = await launchExtension();
  try {
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);

    await options.getByLabel('Provider URL').fill(`${origin}/v1`);
    await options.getByLabel('API token').fill('test-token');
    await options.getByLabel('Model').fill('test-model');
    await options.getByRole('button', { name: 'Save & test' }).click();
    await expect(options.getByText('Provider connection succeeded.')).toBeVisible();

    await options.getByRole('button', { name: 'Reset defaults' }).click();
    await expect(options.getByText('Settings reset to defaults.')).toBeVisible();
    await expect(options.getByLabel('Provider URL')).toHaveValue('');
  } finally {
    await closeExtension(context, userDataDir);
  }
});

test('keeps text unchanged and shows provider errors', async () => {
  const { context, extensionId, userDataDir } = await launchExtension();
  try {
    await configureVisibleSiteOnly(context, extensionId);
    const page = await context.newPage();
    await page.goto(origin);

    await rewriteSelection(page, '#input', 0, 5);

    await expect(page.locator('#input')).toHaveValue('rough input text');
    await expect
      .poll(() => page.locator('#cerberus-ai-writer-overlay').evaluate((host) => host.shadowRoot?.querySelector('[role="status"]')?.textContent ?? ''))
      .toContain('Provider URL is required.');
  } finally {
    await closeExtension(context, userDataDir);
  }
});
