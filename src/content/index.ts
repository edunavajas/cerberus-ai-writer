import { TRANSFORM_TEXT, type TransformResponse } from '../shared/types';
import { debugError, debugLog, debugWarn } from '../shared/debug';
import { getActiveEditor, type EditorAdapter, type SelectionGeometry } from './editor-adapters';
import { CerberusOverlay } from './overlay';

type RuntimeSender = (message: unknown) => Promise<TransformResponse>;

const PROOF_OF_LIFE_BANNER_ID = 'cerberus-proof-of-life';
const PROOF_OF_LIFE_PAGE_MARKER_ID = 'cerberus-proof-of-life-page-marker';
const PROOF_OF_LIFE_PAGE_ATTRIBUTE = 'data-cerberus-loaded';

type CerberusWindow = Window & typeof globalThis & {
  __CERBERUS_LOADED__?: boolean;
};

function restrictedPage(): boolean {
  return !['http:', 'https:'].includes(window.location.protocol);
}

function createRuntimeSender(): RuntimeSender {
  return (message: unknown) => chrome.runtime.sendMessage(message) as Promise<TransformResponse>;
}

function installProofOfLife(documentRef: Document = document, windowRef: CerberusWindow = window as CerberusWindow): void {
  installProofOfLifeBanner(documentRef);
  installProofOfLifeMarker(documentRef, windowRef);
}

function installProofOfLifeBanner(documentRef: Document): void {
  const existing = documentRef.getElementById(PROOF_OF_LIFE_BANNER_ID);
  const banner = existing instanceof HTMLDivElement ? existing : documentRef.createElement('div');

  banner.id = PROOF_OF_LIFE_BANNER_ID;
  banner.textContent = 'CERBERUS LOADED';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.style.position = 'fixed';
  banner.style.top = '16px';
  banner.style.right = '16px';
  banner.style.zIndex = '2147483647';
  banner.style.padding = '12px 16px';
  banner.style.border = '3px solid #ffffff';
  banner.style.borderRadius = '12px';
  banner.style.background = 'linear-gradient(135deg, #7f1d1d, #dc2626)';
  banner.style.boxShadow = '0 12px 30px rgba(0, 0, 0, 0.45)';
  banner.style.color = '#ffffff';
  banner.style.fontFamily = 'ui-sans-serif, system-ui, sans-serif';
  banner.style.fontSize = '20px';
  banner.style.fontWeight = '900';
  banner.style.letterSpacing = '0.08em';
  banner.style.lineHeight = '1';
  banner.style.pointerEvents = 'none';

  if (!banner.isConnected) {
    (documentRef.body ?? documentRef.documentElement).append(banner);
  }
}

function installProofOfLifeMarker(documentRef: Document, windowRef: CerberusWindow): void {
  windowRef.__CERBERUS_LOADED__ = true;
  documentRef.documentElement.setAttribute(PROOF_OF_LIFE_PAGE_ATTRIBUTE, 'true');

  if (documentRef.getElementById(PROOF_OF_LIFE_PAGE_MARKER_ID)) {
    return;
  }

  const markerScript = documentRef.createElement('script');
  markerScript.id = PROOF_OF_LIFE_PAGE_MARKER_ID;
  markerScript.textContent = 'window.__CERBERUS_LOADED__ = true;';
  (documentRef.head ?? documentRef.documentElement).append(markerScript);
}

function isInsideOverlay(overlay: CerberusOverlay, node: Node | null | EventTarget | undefined): boolean {
  if (!(node instanceof Node)) return false;
  return overlay.host.contains(node) || Boolean(overlay.host.shadowRoot?.contains(node));
}

export class ContentController {
  private activeEditor: EditorAdapter | null = null;
  private readonly overlay: CerberusOverlay;
  private readonly sendMessage: RuntimeSender;
  private readonly listeners: Array<() => void> = [];
  private updateHandle = 0;
  private lastInteractedTarget: EventTarget | null = null;
  private lastRefreshState = '';

  constructor(overlay = new CerberusOverlay(), sendMessage = createRuntimeSender()) {
    this.overlay = overlay;
    this.sendMessage = sendMessage;
  }

  start(): void {
    if (restrictedPage()) {
      debugWarn('Content script skipped restricted page.', { protocol: window.location.protocol, href: window.location.href });
      return;
    }

    installProofOfLife();
    debugLog('Content controller started.', { href: window.location.href });

    this.listen(document, 'focusin', (e) => {
      const target = (e as FocusEvent).target;
      if (isInsideOverlay(this.overlay, target)) return;
      this.lastInteractedTarget = target;
      this.scheduleUpdate();
    }, true);

    this.listen(document, 'click', (e) => {
      if (isInsideOverlay(this.overlay, (e as MouseEvent).target)) return;
      this.lastInteractedTarget = (e as MouseEvent).target;
      this.scheduleUpdate();
    }, true);

    this.listen(document, 'focusout', (e) => {
      const related = (e as FocusEvent).relatedTarget;
      if (isInsideOverlay(this.overlay, related)) return;
      this.scheduleUpdate();
    }, true);

    this.listen(document, 'keyup', () => this.scheduleUpdate(), true);
    this.listen(document, 'mouseup', () => this.scheduleUpdate(), true);
    this.listen(document, 'selectionchange', () => this.scheduleUpdate());
    this.listen(window, 'scroll', () => this.scheduleUpdate(), true);
    this.listen(window, 'resize', () => this.scheduleUpdate());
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
    const activeElement = document.activeElement;
    if (isInsideOverlay(this.overlay, activeElement)) {
      return;
    }

    const target = this.lastInteractedTarget ?? activeElement;
    const editor = getActiveEditor(target);
    const geometry = editor?.getSelectionGeometry();
    const nextState = this.describeRefreshState(editor, geometry, target);

    if (nextState !== this.lastRefreshState) {
      this.lastRefreshState = nextState;
      debugLog('Active editor refresh.', JSON.parse(nextState) as object);
    }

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
      debugWarn('Activation aborted: no active editor found.');
      this.overlay.hide();
      return;
    }

    const selectionSnapshot = editor.captureSelection();
    const selectedText = editor.getSelectedText(selectionSnapshot);
    const hasSelection = selectedText.trim().length > 0;
    const text = hasSelection ? selectedText : editor.getAllText();

    debugLog('Selection snapshot captured.', {
      editorKind: editor.kind,
      snapshot: this.describeSelectionSnapshot(selectionSnapshot),
      selectedLength: selectedText.length,
      fallbackToAllText: !hasSelection,
      requestLength: text.length
    });

    if (!text.trim()) {
      debugWarn('Activation aborted: no text available to transform.', {
        editorKind: editor.kind,
        selectedLength: selectedText.length,
        allTextLength: editor.getAllText().length
      });
      this.overlay.hide();
      return;
    }

    this.overlay.setBusy(true);
    this.overlay.setError('');

    try {
      const message = {
        type: TRANSFORM_TEXT,
        text,
        context: {
          origin: window.location.origin,
          fieldKind: editor.kind,
          mode: hasSelection ? 'selection' : 'all'
        }
      };

      debugLog('Sending transform message to service worker.', {
        editorKind: editor.kind,
        mode: message.context.mode,
        textLength: text.length,
        origin: message.context.origin
      });

      const response = await this.sendMessage(message);
      debugLog(
        'Received transform response from service worker.',
        response.ok ? { ok: true, textLength: response.text.length } : { ok: false, code: response.code, message: response.message }
      );

      if (response.ok) {
        if (hasSelection) {
          const replaceResult = editor.replaceSelection(response.text, selectionSnapshot);
          if (!replaceResult.ok) {
            debugWarn('replaceSelection failed.', { editorKind: editor.kind, reason: replaceResult.reason ?? 'unknown' });
            this.overlay.setError('Cerberus could not reinsert the rewritten selection.');
            return;
          }

          debugLog('replaceSelection completed.', { editorKind: editor.kind, textLength: response.text.length });
        } else {
          const replaceResult = editor.replaceAll(response.text);
          if (!replaceResult.ok) {
            debugWarn('replaceAll failed.', { editorKind: editor.kind, reason: replaceResult.reason ?? 'unknown' });
            this.overlay.setError('Cerberus could not replace the editor text.');
            return;
          }

          debugLog('replaceAll completed.', { editorKind: editor.kind, textLength: response.text.length });
        }
        this.overlay.hide();
        return;
      }

      debugWarn('Service worker returned transform failure.', { code: response.code, message: response.message });
      this.overlay.setError(response.message);
    } catch (error) {
      debugError('Transform messaging failed.', error);
      this.overlay.setError('Cerberus could not reach the extension service worker.');
    } finally {
      this.overlay.setBusy(false);
    }
  }

  private describeRefreshState(editor: EditorAdapter | null, geometry: SelectionGeometry | null | undefined, target: EventTarget | null): string {
    return JSON.stringify({
      target: this.describeTarget(target),
      activeElement: this.describeTarget(document.activeElement),
      editorKind: editor?.kind ?? null,
      editorTag: editor?.element.tagName ?? null,
      hasGeometry: Boolean(geometry),
      selectionLength: editor?.getSelectedText().length ?? 0,
      allTextLength: editor?.getAllText().length ?? 0
    });
  }

  private describeSelectionSnapshot(snapshot: ReturnType<EditorAdapter['captureSelection']>): Record<string, unknown> {
    if (!snapshot) {
      return { kind: null };
    }

    if (snapshot.kind === 'text-control') {
      return { kind: snapshot.kind, start: snapshot.start, end: snapshot.end, length: snapshot.end - snapshot.start };
    }

    return { kind: snapshot.kind, textLength: snapshot.range.toString().length };
  }

  private describeTarget(target: EventTarget | null): string {
    if (!(target instanceof HTMLElement)) {
      return target ? String(target) : 'null';
    }

    const id = target.id ? `#${target.id}` : '';
    return `${target.tagName.toLowerCase()}${id}`;
  }

  private listen(target: EventTarget, type: string, handler: EventListener, options?: boolean | AddEventListenerOptions): void {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime) {
  new ContentController().start();
}
