import { afterEach, describe, expect, it, vi } from 'vitest';
import { CerberusOverlay } from '../../src/content/overlay';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.querySelector('#cerberus-ai-writer-overlay')?.remove();
  vi.restoreAllMocks();
});

describe('CerberusOverlay', () => {
  it('renders an isolated keyboard-accessible button with Cerberus pixel art and activates callback', () => {
    const overlay = new CerberusOverlay(document);
    const onActivate = vi.fn();

    overlay.show({ onActivate });

    const button = overlay.host.shadowRoot?.querySelector('button');
    const icon = overlay.host.shadowRoot?.querySelector('svg.icon');

    expect(overlay.host.style.display).toBe('block');
    expect(button?.getAttribute('aria-label')).toContain('Cerberus');
    expect(button?.textContent).toContain('Cerberus');
    expect(button?.textContent).toContain('Rewrite');
    expect(icon).toBeInstanceOf(SVGElement);

    button?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('uses a fixed bottom-right position and hides safely', () => {
    const overlay = new CerberusOverlay(document);

    overlay.show({ onActivate: vi.fn() });

    expect(overlay.host.style.bottom).toBe('24px');
    expect(overlay.host.style.right).toBe('24px');
    expect(overlay.host.style.top).toBe('auto');
    expect(overlay.host.style.left).toBe('auto');

    overlay.setError('Provider failed');
    expect(overlay.host.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('Provider failed');

    overlay.hide();

    expect(overlay.host.style.display).toBe('none');
    expect(overlay.host.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('prevents pointer interaction from stealing editor focus before activation', () => {
    const overlay = new CerberusOverlay(document);
    overlay.show({ onActivate: vi.fn() });

    const button = overlay.host.shadowRoot?.querySelector('button');
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    const allowed = button?.dispatchEvent(event);

    expect(allowed).toBe(false);
    expect(event.defaultPrevented).toBe(true);
  });
});
