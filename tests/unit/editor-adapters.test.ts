import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEditorAdapter, getActiveEditorWithSelection } from '../../src/content/editor-adapters';

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('editor adapters', () => {
  it('reads and replaces selected input text and dispatches editor events', () => {
    const input = document.createElement('input');
    input.value = 'hello rough world';
    document.body.append(input);
    input.focus();
    input.setSelectionRange(6, 11);

    const events: string[] = [];
    input.addEventListener('input', () => events.push('input'));
    input.addEventListener('change', () => events.push('change'));

    const adapter = getActiveEditorWithSelection(input);

    expect(adapter?.kind).toBe('input');
    expect(adapter?.getSelectedText()).toBe('rough');

    adapter?.replaceSelection('clear');

    expect(input.value).toBe('hello clear world');
    expect(events).toEqual(['input', 'change']);
  });

  it('ignores unsafe or unavailable text controls', () => {
    const password = document.createElement('input');
    password.type = 'password';
    password.value = 'secret';
    password.setSelectionRange(0, 6);

    const readonly = document.createElement('textarea');
    readonly.readOnly = true;
    readonly.value = 'cannot edit';
    readonly.setSelectionRange(0, 6);

    document.body.append(password, readonly);

    expect(createEditorAdapter(password)).toBeNull();
    expect(createEditorAdapter(readonly)).toBeNull();
  });

  it('reads and replaces contenteditable selections', () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'Make this better';
    document.body.append(editor);

    const textNode = editor.firstChild;
    expect(textNode).toBeInstanceOf(Text);

    const range = document.createRange();
    range.setStart(textNode as Text, 5);
    range.setEnd(textNode as Text, 9);

    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    Object.defineProperty(range, 'getBoundingClientRect', {
      configurable: true,
      value: vi.fn(() => new DOMRect(10, 20, 40, 12))
    });

    const events: string[] = [];
    editor.addEventListener('input', () => events.push('input'));
    editor.addEventListener('change', () => events.push('change'));

    const adapter = createEditorAdapter(editor);

    expect(adapter?.kind).toBe('contenteditable');
    expect(adapter?.getSelectedText()).toBe('this');
    expect(adapter?.getSelectionGeometry()?.rect.x).toBe(10);

    adapter?.replaceSelection('it');

    expect(editor.textContent).toBe('Make it better');
    expect(events).toEqual(['input', 'change']);
  });

  it('uses rich HTML insertion for multiline ProseMirror contenteditable replacements', () => {
    const editor = document.createElement('div');
    editor.className = 'tiptap ProseMirror';
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'rough draft';
    document.body.append(editor);

    const range = document.createRange();
    range.selectNodeContents(editor.firstChild as Text);

    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand
    });

    const adapter = createEditorAdapter(editor);
    const result = adapter?.replaceSelection('Primer párrafo\nsegunda línea\n\n- punto uno\n- punto dos');

    expect(result).toEqual({ ok: true });
    expect(execCommand).toHaveBeenCalledWith(
      'insertHTML',
      false,
      '<p>Primer párrafo<br>segunda línea</p><p>- punto uno<br>- punto dos</p>'
    );
  });

  it('preserves multiline structure when replacing all contenteditable content', () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'draft';
    document.body.append(editor);

    const adapter = createEditorAdapter(editor);
    const result = adapter?.replaceAll('Primer párrafo\nsegunda línea\n\n- punto uno\n- punto dos');

    expect(result).toEqual({ ok: true });
    expect(editor.innerHTML).toBe('<p>Primer párrafo<br>segunda línea</p><p>- punto uno<br>- punto dos</p>');
  });

  it('finds a contenteditable root from a selected text node', () => {
    const editor = document.createElement('div');
    editor.className = 'tiptap ProseMirror';
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'esto es lo que escribo';
    document.body.append(editor);

    const textNode = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 4);

    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    const adapter = createEditorAdapter(textNode);

    expect(adapter?.kind).toBe('contenteditable');
    expect(adapter?.element).toBe(editor);
    expect(adapter?.getSelectedText()).toBe('esto');
  });
});
