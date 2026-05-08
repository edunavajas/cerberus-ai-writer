import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContentController } from '../../src/content';
import type { TransformResponse } from '../../src/shared/types';

class OverlayDouble {
  visible = false;
  busy = false;
  error = '';
  activate: (() => void) | null = null;
  host = {
    contains: () => false,
    shadowRoot: null
  };

  show(options: { onActivate: () => void }): void {
    this.visible = true;
    this.activate = options.onActivate;
  }

  hide(): void {
    this.visible = false;
    this.activate = null;
    this.error = '';
  }

  setBusy(value: boolean): void {
    this.busy = value;
  }

  setError(message: string): void {
    this.error = message;
  }
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('ContentController', () => {
  it('sends selected text and replaces it with transformed response', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'please improve this sentence';
    document.body.append(textarea);
    textarea.focus();
    textarea.setSelectionRange(7, 14);

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>().mockResolvedValue({ ok: true, text: 'polish' });
    const controller = new ContentController(overlay as never, sendMessage);

    controller.refresh();
    overlay.activate?.();
    await Promise.resolve();

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'TRANSFORM_TEXT',
      text: 'improve',
      context: { origin: window.location.origin, fieldKind: 'textarea', mode: 'selection' }
    });
    expect(textarea.value).toBe('please polish this sentence');
    expect(overlay.visible).toBe(false);
  });

  it('sends all text when no selection exists and replaces everything', async () => {
    const input = document.createElement('input');
    input.value = 'rewrite everything';
    document.body.append(input);
    input.focus();
    // No selection range set => no selection

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>().mockResolvedValue({ ok: true, text: 'completely rewritten' });
    const controller = new ContentController(overlay as never, sendMessage);

    controller.refresh();
    overlay.activate?.();
    await Promise.resolve();

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'TRANSFORM_TEXT',
      text: 'rewrite everything',
      context: { origin: window.location.origin, fieldKind: 'input', mode: 'all' }
    });
    expect(input.value).toBe('completely rewritten');
    expect(overlay.visible).toBe(false);
  });

  it('shows service errors without replacing selected text', async () => {
    const input = document.createElement('input');
    input.value = 'keep original';
    document.body.append(input);
    input.focus();
    input.setSelectionRange(0, 4);

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>().mockResolvedValue({
      ok: false,
      code: 'MISSING_SETTINGS',
      message: 'Configure provider settings first.'
    });
    const controller = new ContentController(overlay as never, sendMessage);

    controller.refresh();
    overlay.activate?.();
    await Promise.resolve();

    expect(input.value).toBe('keep original');
    expect(overlay.error).toBe('Configure provider settings first.');
    expect(overlay.busy).toBe(false);
  });
});
