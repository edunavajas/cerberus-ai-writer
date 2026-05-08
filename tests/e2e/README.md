# E2E fixtures

Run these tests after a production build:

```bash
npm run build
npm run test:e2e
```

The Playwright suite loads `dist/` as an unpacked Chromium MV3 extension, starts a local OpenAI-compatible fixture server, and covers:

- successful input, textarea, and contenteditable rewrites through the content script and service worker;
- options save, provider test, and reset;
- missing-settings error handling that keeps editor text unchanged.

The fixture provider uses loopback HTTP. Production providers remain HTTPS-only; loopback HTTP is accepted solely so the E2E suite can run without external network access or test credentials.

If Chromium cannot start because system libraries are missing, run `npx playwright install --with-deps chromium` where OS package installation is allowed and rerun the same commands.
