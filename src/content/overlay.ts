const HOST_ID = 'cerberus-ai-writer-overlay';
const VIEWPORT_PADDING = 8;

export interface OverlayShowOptions {
  rect: DOMRect;
  onActivate: () => void;
}

export class CerberusOverlay {
  readonly host: HTMLDivElement;
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLSpanElement;
  private onActivate: (() => void) | null = null;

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
          .wrap { display: inline-flex; align-items: center; gap: 6px; font-family: ui-sans-serif, system-ui, sans-serif; }
          button {
            width: 34px;
            height: 34px;
            border: 2px solid #2b1b46;
            border-radius: 8px;
            background: linear-gradient(135deg, #171026, #3a235f);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
            color: #f5e9ff;
            cursor: pointer;
            font-size: 20px;
            line-height: 1;
          }
          button:hover, button:focus-visible { outline: 2px solid #bd8cff; outline-offset: 2px; }
          button[aria-busy="true"] { cursor: wait; opacity: 0.72; }
          .status { max-width: 260px; color: #fff; background: #4a1632; border-radius: 6px; padding: 5px 8px; font-size: 12px; }
          .status:empty { display: none; }
        </style>
        <span class="wrap">
          <button type="button" aria-label="Rewrite with Cerberus" title="Rewrite with Cerberus">
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;margin:auto;">
              <!-- Pixel-art Cerberus: three-headed dog -->
              <rect x="9" y="2" width="4" height="3" fill="#c084fc"/>
              <rect x="5" y="3" width="3" height="3" fill="#c084fc"/>
              <rect x="14" y="3" width="3" height="3" fill="#c084fc"/>
              <rect x="9" y="5" width="4" height="2" fill="#a855f7"/>
              <rect x="5" y="6" width="3" height="2" fill="#a855f7"/>
              <rect x="14" y="6" width="3" height="2" fill="#a855f7"/>
              <rect x="7" y="8" width="8" height="4" fill="#7e22ce"/>
              <rect x="6" y="9" width="2" height="2" fill="#a855f7"/>
              <rect x="14" y="9" width="2" height="2" fill="#a855f7"/>
              <rect x="8" y="12" width="6" height="3" fill="#581c87"/>
              <rect x="7" y="13" width="2" height="2" fill="#7e22ce"/>
              <rect x="13" y="13" width="2" height="2" fill="#7e22ce"/>
              <rect x="9" y="15" width="4" height="2" fill="#3b0764"/>
              <rect x="8" y="16" width="2" height="2" fill="#581c87"/>
              <rect x="12" y="16" width="2" height="2" fill="#581c87"/>
              <!-- Eyes -->
              <rect x="6" y="4" width="1" height="1" fill="#fef08a"/>
              <rect x="7" y="4" width="1" height="1" fill="#fef08a"/>
              <rect x="10" y="3" width="1" height="1" fill="#fef08a"/>
              <rect x="11" y="3" width="1" height="1" fill="#fef08a"/>
              <rect x="15" y="4" width="1" height="1" fill="#fef08a"/>
              <rect x="16" y="4" width="1" height="1" fill="#fef08a"/>
            </svg>
          </button>
          <span class="status" role="status" aria-live="polite"></span>
        </span>
      `;
    }

    this.button = this.host.shadowRoot?.querySelector('button') ?? documentRef.createElement('button');
    this.status = this.host.shadowRoot?.querySelector('.status') ?? documentRef.createElement('span');
    this.button.addEventListener('click', () => this.activate());
    this.button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.activate();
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
  }

  hide(): void {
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

  private activate(): void {
    if (this.button.disabled) {
      return;
    }

    this.onActivate?.();
  }

  private positionNear(rect: DOMRect): void {
    // Position at top-right corner of the editor for better visibility
    const topCandidate = rect.top + VIEWPORT_PADDING;
    const leftCandidate = rect.right - 34 - VIEWPORT_PADDING;
    const top = Math.min(Math.max(topCandidate, VIEWPORT_PADDING), window.innerHeight - 42);
    const left = Math.min(Math.max(leftCandidate, VIEWPORT_PADDING), window.innerWidth - 42);

    this.host.style.top = `${top}px`;
    this.host.style.left = `${left}px`;
  }
}
