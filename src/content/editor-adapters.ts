import type { EditableFieldKind } from '../shared/types';

const BLOCKED_INPUT_TYPES = new Set(['password', 'hidden', 'file', 'checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'color']);

export interface SelectionGeometry {
  rect: DOMRect;
}

export interface EditorAdapter {
  readonly element: HTMLElement;
  readonly kind: EditableFieldKind;
  getSelectedText(): string;
  getAllText(): string;
  getSelectionGeometry(): SelectionGeometry | null;
  replaceSelection(nextText: string): void;
  replaceAll(nextText: string): void;
}

function dispatchEditorEvents(element: HTMLElement): void {
  element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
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

  getSelectedText(): string {
    const selection = getTextControlSelection(this.element);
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

  replaceSelection(nextText: string): void {
    const selection = getTextControlSelection(this.element);
    if (!selection) {
      return;
    }

    this.element.setRangeText(nextText, selection.start, selection.end, 'end');
    dispatchEditorEvents(this.element);
  }

  replaceAll(nextText: string): void {
    this.element.value = nextText;
    dispatchEditorEvents(this.element);
  }
}

function contentEditableRoot(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) {
    return null;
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

  constructor(element: HTMLElement) {
    this.element = element;
  }

  getSelectedText(): string {
    const selection = window.getSelection();
    if (!selection || !selectionBelongsTo(this.element, selection)) {
      return '';
    }

    return selection.toString();
  }

  getAllText(): string {
    return this.element.innerText || this.element.textContent || '';
  }

  getSelectionGeometry(): SelectionGeometry | null {
    const selection = window.getSelection();
    if (selection && selectionBelongsTo(this.element, selection)) {
      const range = selection.getRangeAt(0);
      const rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : this.element.getBoundingClientRect();
      return { rect: rect.width || rect.height ? rect : this.element.getBoundingClientRect() };
    }

    return { rect: this.element.getBoundingClientRect() };
  }

  replaceSelection(nextText: string): void {
    const selection = window.getSelection();
    if (!selection || !selectionBelongsTo(this.element, selection)) {
      return;
    }

    const range = selection.getRangeAt(0);
    range.deleteContents();
    const replacement = document.createTextNode(nextText);
    range.insertNode(replacement);

    range.setStartAfter(replacement);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);

    dispatchEditorEvents(this.element);
  }

  replaceAll(nextText: string): void {
    this.element.innerText = nextText;
    dispatchEditorEvents(this.element);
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
