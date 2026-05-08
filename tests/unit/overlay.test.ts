import { afterEach, describe, expect, it, vi } from 'vitest';
import { CerberusOverlay } from '../../src/content/overlay';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.querySelector('#cerberus-ai-writer-overlay')?.remove();
  vi.restoreAllMocks();
});

describe('CerberusOverlay', () => {
  it('renders an isolated keyboard-accessible button and activates callback', () => {
    const overlay = new CerberusOverlay(document);
    const onActivate = vi.fn();

    overlay.show({ rect: new DOMRect(20, 20, 80, 20), onActivate });

    const button = overlay.host.shadowRoot?.querySelector('button');

    expect(overlay.host.style.display).toBe('block');
    expect(button?.getAttribute('aria-label')).toContain('Cerberus');

    button?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('positions within viewport and hides safely', () => {
    vi.stubGlobal('innerWidth', 100);
    vi.stubGlobal('innerHeight', 100);

    const overlay = new CerberusOverlay(document);

    overlay.show({ rect: new DOMRect(90, 90, 60, 60), onActivate: vi.fn() });

    expect(Number.parseInt(overlay.host.style.top, 10)).toBeLessThanOrEqual(58);
    expect(Number.parseInt(overlay.host.style.left, 10)).toBeLessThanOrEqual(58);

    overlay.setError('Provider failed');
    expect(overlay.host.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('Provider failed');

    overlay.hide();

    expect(overlay.host.style.display).toBe('none');
    expect(overlay.host.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('');
  });
});
