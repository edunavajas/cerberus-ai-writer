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
  it('starts without installing temporary diagnostics', () => {
    const overlay = new OverlayDouble();
    const controller = new ContentController(overlay as never, vi.fn());

    controller.start();

    expect(document.getElementById('cerberus-proof-of-life')).toBeNull();
    expect(document.getElementById('cerberus-proof-of-life-page-marker')).toBeNull();
    expect(document.documentElement.hasAttribute('data-cerberus-loaded')).toBe(false);

    controller.stop();
  });

  it('sends selected text and replaces it with transformed response', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'please improve this sentence';
    document.body.append(textarea);
    textarea.focus();
    textarea.setSelectionRange(7, 14);

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>().mockResolvedValue({ ok: true, text: 'polish' });
    const controller = new ContentController(overlay as never, sendMessage, vi.fn().mockResolvedValue(true));

    controller.start();
    await Promise.resolve();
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

    controller.stop();
  });

  it('sends all text when no selection exists and replaces everything', async () => {
    const input = document.createElement('input');
    input.value = 'rewrite everything';
    document.body.append(input);
    input.focus();
    // No selection range set => no selection

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>().mockResolvedValue({ ok: true, text: 'completely rewritten' });
    const controller = new ContentController(overlay as never, sendMessage, vi.fn().mockResolvedValue(true));

    controller.start();
    await Promise.resolve();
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

    controller.stop();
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
    const controller = new ContentController(overlay as never, sendMessage, vi.fn().mockResolvedValue(true));

    controller.start();
    await Promise.resolve();
    controller.refresh();
    overlay.activate?.();
    await Promise.resolve();

    expect(input.value).toBe('keep original');
    expect(overlay.error).toBe('Configure provider settings first.');
    expect(overlay.busy).toBe(false);

    controller.stop();
  });

  it('preserves a contenteditable selection even if overlay interaction clears the live selection', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'rough editable text';
    document.body.append(editor);
    editor.focus();

    const textNode = editor.firstChild;
    expect(textNode).toBeInstanceOf(Text);

    const range = document.createRange();
    range.setStart(textNode as Text, 0);
    range.setEnd(textNode as Text, 5);

    Object.defineProperty(range, 'getBoundingClientRect', {
      configurable: true,
      value: vi.fn(() => new DOMRect(10, 20, 40, 12))
    });

    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>().mockResolvedValue({ ok: true, text: 'Polished' });
    const controller = new ContentController(overlay as never, sendMessage, vi.fn().mockResolvedValue(true));

    controller.start();
    await Promise.resolve();
    controller.refresh();
    selection?.removeAllRanges();
    overlay.activate?.();
    await Promise.resolve();

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'TRANSFORM_TEXT',
      text: 'rough',
      context: { origin: window.location.origin, fieldKind: 'contenteditable', mode: 'selection' }
    });
    expect(editor.textContent).toBe('Polished editable text');
    expect(overlay.visible).toBe(false);

    controller.stop();
  });

  it('does not show Cerberus when the current site is not allowed', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'please improve this sentence';
    document.body.append(textarea);
    textarea.focus();
    textarea.setSelectionRange(0, 6);

    const overlay = new OverlayDouble();
    const sendMessage = vi.fn<(_: unknown) => Promise<TransformResponse>>();
    const controller = new ContentController(overlay as never, sendMessage, vi.fn().mockResolvedValue(false));

    controller.start();
    await Promise.resolve();
    controller.refresh();

    expect(overlay.visible).toBe(false);
    expect(overlay.activate).toBeNull();
    expect(sendMessage).not.toHaveBeenCalled();

    controller.stop();
  });
});
