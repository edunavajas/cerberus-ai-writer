## Summary

- 

## Chain Context

| Field | Value |
|-------|-------|
| Chain | `cerberus-ai-writer-extension` |
| Tracker PR | Not needed — stacked-to-main chain |
| Position | PR4 of 4 |
| Base | `<target branch>` |
| Depends on | PR1 foundation, PR2 content/editor, PR3 AI/settings |
| Follow-up | None — final verification/docs slice |
| Review budget | `<changed lines>` / 400 |
| Starts at | AI/settings slice complete |
| Ends with | E2E fixtures, docs, CI, PR checklist, and final hygiene complete |

### Chain Overview

```text
main
 └── PR1 Foundation shell
      └── PR2 Content/editor integration
           └── PR3 AI/settings
                └── 📍 PR4 E2E/docs/hygiene
```

### Scope

- Included:
  - final tests or fixtures for this slice;
  - documentation and local usage instructions;
  - CI/review hygiene updates.
- Intentionally excluded:
  - new product features beyond the planned extension MVP;
  - Chrome Web Store submission assets;
  - provider-specific SDK integrations.

## Verification

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run test:e2e` or documented environment blocker

## Privacy and permissions checklist

- [ ] No telemetry or backend was added.
- [ ] API tokens are not exposed to content scripts or page context.
- [ ] Selected text is sent only after explicit user action.
- [ ] Permission changes are explained in the summary.

## Review notes

- Review this PR in isolation.
- Do not re-review prior PR slices unless this diff changes their behavior.
- If this exceeds 400 changed lines, request maintainer-applied `size:exception` and document the rationale.
