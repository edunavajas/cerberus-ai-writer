import { debugLog, debugWarn } from '../shared/debug';

const HOST_ID = 'cerberus-ai-writer-overlay';
const VIEWPORT_PADDING = 8;
const BUTTON_WIDTH = 132;
const BUTTON_HEIGHT = 48;

export interface OverlayShowOptions {
  rect: DOMRect;
  onActivate: () => void;
}

export class CerberusOverlay {
  readonly host: HTMLDivElement;
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLSpanElement;
  private onActivate: (() => void) | null = null;
  private lastShowSignature = '';

  constructor(documentRef: Document = document) {
    const existing = documentRef.getElementById(HOST_ID);
    this.host = existing instanceof HTMLDivElement ? existing : documentRef.createElement('div');
    this.host.id = HOST_ID;
    this.host.style.position = 'fixed';
    this.host.style.zIndex = '2147483647';
    this.host.style.display = 'none';
    this.host.style.pointerEvents = 'auto';

    if (!this.host.shadowRoot) {
      const shadow = this.host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          :host { all: initial; }
          .wrap { display: inline-flex; align-items: flex-start; gap: 8px; font-family: ui-sans-serif, system-ui, sans-serif; }
          button {
            min-width: 132px;
            min-height: 48px;
            padding: 0 18px;
            border: 3px solid #13081f;
            border-radius: 12px;
            background: linear-gradient(135deg, #f97316, #dc2626);
            box-shadow: 0 10px 24px rgba(0, 0, 0, 0.38);
            color: #ffffff;
            cursor: pointer;
            font-size: 18px;
            font-weight: 800;
            letter-spacing: 0.04em;
            line-height: 1;
            text-transform: none;
          }
          button:hover, button:focus-visible {
            outline: 3px solid #fff;
            outline-offset: 2px;
            filter: brightness(1.06);
          }
          button[aria-busy="true"] { cursor: wait; opacity: 0.72; }
          .status {
            max-width: 280px;
            color: #fff;
            background: #4a1632;
            border: 2px solid #250816;
            border-radius: 8px;
            padding: 8px 10px;
            font-size: 12px;
            font-weight: 600;
          }
          .status:empty { display: none; }
        </style>
        <span class="wrap">
          <button type="button" aria-label="Rewrite with Cerberus" title="Rewrite with Cerberus">Cerberus</button>
          <span class="status" role="status" aria-live="polite"></span>
        </span>
      `;
    }

    this.button = this.host.shadowRoot?.querySelector('button') ?? documentRef.createElement('button');
    this.status = this.host.shadowRoot?.querySelector('.status') ?? documentRef.createElement('span');
    const preventFocusSteal = (event: Event) => event.preventDefault();
    this.button.addEventListener('pointerdown', preventFocusSteal);
    this.button.addEventListener('mousedown', preventFocusSteal);
    this.button.addEventListener('click', () => this.activate('click'));
    this.button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.activate(`keyboard:${event.key}`);
      }
    });

    if (!this.host.isConnected) {
      documentRef.documentElement.append(this.host);
    }
  }

  show(options: OverlayShowOptions): void {
    this.onActivate = options.onActivate;
    this.setBusy(false);
    this.setError('');
    this.positionNear(options.rect);
    this.host.style.display = 'block';
    const details = {
      top: this.host.style.top,
      left: this.host.style.left,
      width: Math.round(options.rect.width),
      height: Math.round(options.rect.height)
    };
    const signature = JSON.stringify(details);
    if (signature !== this.lastShowSignature) {
      this.lastShowSignature = signature;
      debugLog('Overlay shown near active editor.', details);
    }
  }

  hide(): void {
    if (this.host.style.display !== 'none') {
      debugLog('Overlay hidden.');
    }
    this.lastShowSignature = '';
    this.host.style.display = 'none';
    this.onActivate = null;
    this.setBusy(false);
    this.setError('');
  }

  setBusy(isBusy: boolean): void {
    this.button.disabled = isBusy;
    this.button.setAttribute('aria-busy', String(isBusy));
  }

  setError(message: string): void {
    this.status.textContent = message;
  }

  private activate(trigger: string): void {
    if (this.button.disabled) {
      debugWarn('Overlay activation ignored because button is busy.', { trigger });
      return;
    }

    debugLog('Overlay activation triggered.', { trigger });
    this.onActivate?.();
  }

  private positionNear(rect: DOMRect): void {
    const maxTop = Math.max(VIEWPORT_PADDING, window.innerHeight - BUTTON_HEIGHT - VIEWPORT_PADDING);
    const maxLeft = Math.max(VIEWPORT_PADDING, window.innerWidth - BUTTON_WIDTH - VIEWPORT_PADDING);
    const topCandidate = rect.top + VIEWPORT_PADDING;
    const leftCandidate = rect.right - BUTTON_WIDTH - VIEWPORT_PADDING;
    const bottomCandidate = rect.bottom - BUTTON_HEIGHT - VIEWPORT_PADDING;
    const fallbackLeft = rect.left + VIEWPORT_PADDING;
    const top = Math.min(Math.max(topCandidate, VIEWPORT_PADDING), maxTop);
    const preferredLeft = leftCandidate >= VIEWPORT_PADDING ? leftCandidate : fallbackLeft;
    const left = Math.min(Math.max(preferredLeft, VIEWPORT_PADDING), maxLeft);

    if (rect.height < BUTTON_HEIGHT + VIEWPORT_PADDING * 2 && bottomCandidate > VIEWPORT_PADDING) {
      this.host.style.top = `${Math.min(bottomCandidate, maxTop)}px`;
      this.host.style.left = `${left}px`;
      return;
    }

    this.host.style.top = `${top}px`;
    this.host.style.left = `${left}px`;
  }
}
