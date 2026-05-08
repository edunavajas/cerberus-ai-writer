# Cerberus AI Writer

Cerberus AI Writer is a local-first Chromium Manifest V3 extension that rewrites selected text with your own OpenAI-compatible provider. It has no backend and no telemetry: selected text is sent only after you click the Cerberus trigger.

## Quick path

1. Install and build:
   ```bash
   npm install
   npm run build
   ```
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `dist/`.
3. Open the extension options page, configure your provider URL, API token, model, and writing rules.
4. Select text in an `input`, `textarea`, or contenteditable editor and click the Cerberus button.

## Local verification

Run these before asking for review:

| Check | Command | Purpose |
|---|---|---|
| Install | `npm install` | Restore pinned dependencies from `package-lock.json`. |
| Lint | `npm run lint` | Check TypeScript, tests, config, and docs-facing source for lint errors. |
| Typecheck | `npm run typecheck` | Validate strict TypeScript contracts. |
| Unit tests | `npm test` | Cover settings, messages, editor adapters, overlay, content controller, service worker, and AI client behavior. |
| Coverage | `npm run coverage` | Generate Vitest coverage in `coverage/` for unit/integration tests. |
| Build | `npm run build` | Generate the unpacked MV3 extension in `dist/`. |
| E2E | `npm run test:e2e` | Load `dist/` in Chromium and run extension fixtures. |

> E2E requires Chromium system dependencies. If Playwright reports missing libraries, run `npx playwright install --with-deps chromium` on a machine where OS package installation is allowed, then rerun `npm run build && npm run test:e2e`.

## Provider setup

| Field | What to enter |
|---|---|
| Provider URL | HTTPS OpenAI-compatible base URL, for example `https://api.openai.com/v1`. Loopback `http://localhost` / `http://127.0.0.1` is accepted only for local E2E fixtures. |
| API token | A scoped provider token. It is stored in `chrome.storage.local`. |
| Model | The model name your provider expects. |
| Timeout | Request timeout in milliseconds, clamped from 5–60 seconds. |
| Writing rules | Reusable style instructions applied to every rewrite. |

Use **Save & test** from the options page to verify the provider connection before rewriting editor text.

## Privacy and security model

- No Cerberus-hosted backend exists for this MVP.
- No telemetry is collected.
- API tokens are kept in Chrome extension local storage, not synced storage and not an OS keychain.
- Non-secret preferences can use Chrome sync storage.
- Selected text is sent only after explicit user activation of the Cerberus overlay.
- Password, hidden, file, disabled, readonly, unsupported, and empty-selection fields are ignored.
- Provider URLs must be HTTPS for normal use; loopback HTTP is limited to local development/E2E fixtures.
- Host permissions are requested dynamically for the configured provider origin. The manifest keeps page injection broad for `http://*/*` and `https://*/*` content scripts so Cerberus can appear in arbitrary web editors, but provider network access is narrowed to optional HTTPS origins plus loopback development origins.

## Supported editors

| Editor type | Behavior |
|---|---|
| `input` | Reads and replaces selected text, then dispatches `input` and `change`. |
| `textarea` | Reads and replaces selected text, then dispatches `input` and `change`. |
| `contenteditable` | Reads and replaces the active selection inside the editable root. |

Browser-internal pages and non-HTTP(S) pages are intentionally out of scope for the content script.

## Development map

```text
src/background/ai-client.ts       OpenAI-compatible fetch, timeout, response normalization
src/background/service-worker.ts  MV3 runtime message handling and storage reads
src/content/editor-adapters.ts    Editor detection, selection, replacement
src/content/overlay.ts            Shadow DOM Cerberus trigger
src/content/index.ts              Content controller wiring selection to transform messages
src/options/main.tsx              Provider settings UI
tests/unit/                       Fast behavior coverage
tests/e2e/                        Chromium extension fixtures
```

## Chained PR context

This repository was implemented as a stacked-to-main SDD chain:

```text
main
 └── PR1 Foundation shell
      └── PR2 Content/editor integration
           └── PR3 AI/settings
                └── 📍 PR4 E2E/docs/hygiene
```

PR4 is the final hygiene slice: E2E fixtures, README completion, CI, PR checklist, and verification fixes.
