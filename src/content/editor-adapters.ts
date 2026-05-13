import type { EditableFieldKind } from '../shared/types';

const BLOCKED_INPUT_TYPES = new Set(['password', 'hidden', 'file', 'checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'color']);

export interface SelectionGeometry {
  rect: DOMRect;
}

export interface ReplaceResult {
  ok: boolean;
  reason?: string;
}

export type EditorSelectionSnapshot =
  | { kind: 'text-control'; start: number; end: number }
  | { kind: 'contenteditable'; range: Range };

export interface EditorAdapter {
  readonly element: HTMLElement;
  readonly kind: EditableFieldKind;
  captureSelection(): EditorSelectionSnapshot | null;
  getSelectedText(snapshot?: EditorSelectionSnapshot | null): string;
  getAllText(): string;
  getSelectionGeometry(): SelectionGeometry | null;
  replaceSelection(nextText: string, snapshot?: EditorSelectionSnapshot | null): ReplaceResult;
  replaceAll(nextText: string): ReplaceResult;
}

function dispatchEditorEvents(element: HTMLElement): void {
  element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

function normalizeEditorNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function multilineTextToRichHtml(text: string): string {
  return normalizeEditorNewlines(text)
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.split('\n').map((line) => escapeHtml(line)).join('<br>'))
    .map((paragraph) => `<p>${paragraph || '<br>'}</p>`)
    .join('');
}

function multilineTextToInlineFragment(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const lines = normalizeEditorNewlines(text).split('\n');

  lines.forEach((line, index) => {
    if (index > 0) {
      fragment.append(document.createElement('br'));
    }

    if (line.length > 0) {
      fragment.append(document.createTextNode(line));
    }
  });

  return fragment;
}

function multilineTextToBlockFragment(text: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = multilineTextToRichHtml(text);
  return template.content;
}

function isVisibleElement(element: HTMLElement): boolean {
  if (element.hidden) {
    return false;
  }

  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function isUsableInput(element: HTMLInputElement): boolean {
  return !element.disabled && !element.readOnly && !BLOCKED_INPUT_TYPES.has(element.type.toLowerCase()) && isVisibleElement(element);
}

function isUsableTextArea(element: HTMLTextAreaElement): boolean {
  return !element.disabled && !element.readOnly && isVisibleElement(element);
}

function getTextControlSelection(element: HTMLInputElement | HTMLTextAreaElement): { start: number; end: number } | null {
  const start = element.selectionStart;
  const end = element.selectionEnd;

  if (start === null || end === null || start === end) {
    return null;
  }

  return { start, end };
}

function textControlRect(element: HTMLInputElement | HTMLTextAreaElement): DOMRect {
  return element.getBoundingClientRect();
}

class TextControlAdapter implements EditorAdapter {
  readonly element: HTMLInputElement | HTMLTextAreaElement;
  readonly kind: EditableFieldKind;

  constructor(element: HTMLInputElement | HTMLTextAreaElement, kind: 'input' | 'textarea') {
    this.element = element;
    this.kind = kind;
  }

  captureSelection(): EditorSelectionSnapshot | null {
    const selection = getTextControlSelection(this.element);
    return selection ? { kind: 'text-control', ...selection } : null;
  }

  getSelectedText(snapshot?: EditorSelectionSnapshot | null): string {
    const selection = snapshot?.kind === 'text-control' ? snapshot : getTextControlSelection(this.element);
    if (!selection) {
      return '';
    }

    return this.element.value.slice(selection.start, selection.end);
  }

  getAllText(): string {
    return this.element.value;
  }

  getSelectionGeometry(): SelectionGeometry | null {
    return { rect: textControlRect(this.element) };
  }

  replaceSelection(nextText: string, snapshot?: EditorSelectionSnapshot | null): ReplaceResult {
    const selection = snapshot?.kind === 'text-control' ? snapshot : getTextControlSelection(this.element);
    if (!selection) {
      return { ok: false, reason: 'selection-missing' };
    }

    this.element.setRangeText(nextText, selection.start, selection.end, 'end');
    dispatchEditorEvents(this.element);
    return { ok: true };
  }

  replaceAll(nextText: string): ReplaceResult {
    this.element.value = nextText;
    dispatchEditorEvents(this.element);
    return { ok: true };
  }
}

function contentEditableRoot(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) {
    const node = target instanceof Node ? target : window.getSelection()?.anchorNode;
    const parent = node instanceof HTMLElement ? node : node?.parentElement;
    if (!parent) {
      return null;
    }

    const fallbackRoot = parent.closest('[contenteditable="true"], [contenteditable="plaintext-only"]');
    return fallbackRoot instanceof HTMLElement ? fallbackRoot : null;
  }

  const root = target.closest('[contenteditable="true"], [contenteditable="plaintext-only"]');
  return root instanceof HTMLElement ? root : null;
}

function selectionBelongsTo(root: HTMLElement, selection: Selection): boolean {
  if (selection.rangeCount === 0 || selection.isCollapsed) {
    return false;
  }

  const anchor = selection.anchorNode;
  const focus = selection.focusNode;
  return Boolean(anchor && focus && root.contains(anchor) && root.contains(focus));
}

class ContentEditableAdapter implements EditorAdapter {
  readonly element: HTMLElement;
  readonly kind = 'contenteditable' as const;
  private lastRange: Range | null = null;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  captureSelection(): EditorSelectionSnapshot | null {
    const range = this.getPreferredRange();
    if (!range) {
      return null;
    }

    return { kind: 'contenteditable', range };
  }

  getSelectedText(snapshot?: EditorSelectionSnapshot | null): string {
    const range = snapshot?.kind === 'contenteditable' ? snapshot.range.cloneRange() : this.getPreferredRange();
    if (!range) {
      return '';
    }

    return range.toString();
  }

  getAllText(): string {
    return this.element.innerText || this.element.textContent || '';
  }

  getSelectionGeometry(): SelectionGeometry | null {
    const liveRange = this.getLiveRange();
    if (liveRange) {
      this.lastRange = liveRange.cloneRange();
    }
    const range = liveRange ?? (this.lastRange && this.rangeBelongsToElement(this.lastRange) ? this.lastRange.cloneRange() : null);
    if (range) {
      const rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : this.element.getBoundingClientRect();
      return { rect: rect.width || rect.height ? rect : this.element.getBoundingClientRect() };
    }

    return { rect: this.element.getBoundingClientRect() };
  }

  replaceSelection(nextText: string, snapshot?: EditorSelectionSnapshot | null): ReplaceResult {
    const range = snapshot?.kind === 'contenteditable' ? snapshot.range.cloneRange() : this.getPreferredRange();
    if (!range) {
      return { ok: false, reason: 'selection-range-missing' };
    }

    const normalizedText = normalizeEditorNewlines(nextText);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }

    if (normalizedText.includes('\n') && typeof document.execCommand === 'function') {
      const inserted = document.execCommand('insertHTML', false, multilineTextToRichHtml(normalizedText));
      if (inserted) {
        const liveSelection = window.getSelection();
        this.lastRange = liveSelection?.rangeCount ? liveSelection.getRangeAt(0).cloneRange() : null;
        dispatchEditorEvents(this.element);
        return { ok: true };
      }
    }

    range.deleteContents();
    const replacement = normalizedText.includes('\n')
      ? multilineTextToInlineFragment(normalizedText)
      : document.createTextNode(normalizedText);
    range.insertNode(replacement);

    range.selectNodeContents(this.element);
    range.collapse(false);
    range.collapse(true);
    this.lastRange = range.cloneRange();

    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }

    dispatchEditorEvents(this.element);
    return { ok: true };
  }

  replaceAll(nextText: string): ReplaceResult {
    const normalizedText = normalizeEditorNewlines(nextText);
    this.element.replaceChildren();
    if (normalizedText.includes('\n')) {
      this.element.append(multilineTextToBlockFragment(normalizedText));
    } else {
      this.element.innerText = normalizedText;
    }
    this.lastRange = null;
    dispatchEditorEvents(this.element);
    return { ok: true };
  }

  private getPreferredRange(): Range | null {
    const liveRange = this.getLiveRange();
    if (liveRange) {
      const range = liveRange.cloneRange();
      this.lastRange = range.cloneRange();
      return range;
    }

    if (this.lastRange && this.rangeBelongsToElement(this.lastRange)) {
      return this.lastRange.cloneRange();
    }

    return null;
  }

  private rangeBelongsToElement(range: Range): boolean {
    return this.element.contains(range.startContainer) && this.element.contains(range.endContainer);
  }

  private getLiveRange(): Range | null {
    const selection = window.getSelection();
    if (!selection || !selectionBelongsTo(this.element, selection)) {
      return null;
    }

    return selection.getRangeAt(0);
  }
}

export function createEditorAdapter(target: EventTarget | null = document.activeElement): EditorAdapter | null {
  if (target instanceof HTMLInputElement && isUsableInput(target)) {
    return new TextControlAdapter(target, 'input');
  }

  if (target instanceof HTMLTextAreaElement && isUsableTextArea(target)) {
    return new TextControlAdapter(target, 'textarea');
  }

  const editableRoot = contentEditableRoot(target);
  if (editableRoot && !editableRoot.getAttribute('aria-readonly') && isVisibleElement(editableRoot)) {
    return new ContentEditableAdapter(editableRoot);
  }

  return null;
}

export function getActiveEditorWithSelection(target: EventTarget | null = document.activeElement): EditorAdapter | null {
  const adapter = createEditorAdapter(target);
  if (!adapter || !adapter.getSelectedText().trim()) {
    return null;
  }

  return adapter;
}

export function getActiveEditor(target: EventTarget | null = document.activeElement): EditorAdapter | null {
  return createEditorAdapter(target);
}
