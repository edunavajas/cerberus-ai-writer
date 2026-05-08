import { TRANSFORM_TEXT, type TransformResponse } from '../shared/types';
import { getActiveEditor, type EditorAdapter } from './editor-adapters';
import { CerberusOverlay } from './overlay';

type RuntimeSender = (message: unknown) => Promise<TransformResponse>;

function restrictedPage(): boolean {
  return !['http:', 'https:'].includes(window.location.protocol);
}

function createRuntimeSender(): RuntimeSender {
  return (message: unknown) => chrome.runtime.sendMessage(message) as Promise<TransformResponse>;
}

export class ContentController {
  private activeEditor: EditorAdapter | null = null;
  private readonly overlay: CerberusOverlay;
  private readonly sendMessage: RuntimeSender;
  private readonly listeners: Array<() => void> = [];
  private updateHandle = 0;
  private lastInteractedTarget: EventTarget | null = null;

  constructor(overlay = new CerberusOverlay(), sendMessage = createRuntimeSender()) {
    this.overlay = overlay;
    this.sendMessage = sendMessage;
  }

  start(): void {
    if (restrictedPage()) {
      return;
    }

    // Track the actual element user interacted with
    this.listen(document, 'focusin', (e) => {
      this.lastInteractedTarget = (e as FocusEvent).target;
      this.scheduleUpdate();
    }, true);
    
    this.listen(document, 'click', (e) => {
      this.lastInteractedTarget = (e as MouseEvent).target;
      this.scheduleUpdate();
    }, true);
    
    this.listen(document, 'keyup', () => this.scheduleUpdate(), true);
    this.listen(document, 'mouseup', () => this.scheduleUpdate(), true);
    this.listen(document, 'selectionchange', () => this.scheduleUpdate());
    this.listen(window, 'scroll', () => this.scheduleUpdate(), true);
    this.listen(window, 'resize', () => this.scheduleUpdate());
    this.listen(document, 'focusout', () => this.scheduleUpdate(), true);
    this.scheduleUpdate();
  }

  stop(): void {
    for (const remove of this.listeners.splice(0)) {
      remove();
    }
    window.clearTimeout(this.updateHandle);
    this.overlay.hide();
    this.activeEditor = null;
  }

  refresh(): void {
    // Try the last interacted target first, then fall back to activeElement
    const target = this.lastInteractedTarget ?? document.activeElement;
    const editor = getActiveEditor(target);
    const geometry = editor?.getSelectionGeometry();

    if (!editor || !geometry) {
      this.activeEditor = null;
      this.overlay.hide();
      return;
    }

    this.activeEditor = editor;
    this.overlay.show({ rect: geometry.rect, onActivate: () => void this.transformActiveSelection() });
  }

  private scheduleUpdate(): void {
    window.clearTimeout(this.updateHandle);
    this.updateHandle = window.setTimeout(() => this.refresh(), 20);
  }

  private async transformActiveSelection(): Promise<void> {
    const editor = this.activeEditor ?? getActiveEditor(document.activeElement);

    if (!editor) {
      this.overlay.hide();
      return;
    }

    const selectedText = editor.getSelectedText();
    const hasSelection = selectedText.trim().length > 0;
    const text = hasSelection ? selectedText : editor.getAllText();

    if (!text.trim()) {
      this.overlay.hide();
      return;
    }

    this.overlay.setBusy(true);
    this.overlay.setError('');

    try {
      const response = await this.sendMessage({
        type: TRANSFORM_TEXT,
        text,
        context: {
          origin: window.location.origin,
          fieldKind: editor.kind,
          mode: hasSelection ? 'selection' : 'all'
        }
      });

      if (response.ok) {
        if (hasSelection) {
          editor.replaceSelection(response.text);
        } else {
          editor.replaceAll(response.text);
        }
        this.overlay.hide();
        return;
      }

      this.overlay.setError(response.message);
    } catch {
      this.overlay.setError('Cerberus could not reach the extension service worker.');
    } finally {
      this.overlay.setBusy(false);
    }
  }

  private listen(target: EventTarget, type: string, handler: EventListener, options?: boolean | AddEventListenerOptions): void {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime) {
  new ContentController().start();
}