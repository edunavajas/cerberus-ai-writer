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
          <button type="button" aria-label="Rewrite selection with Cerberus" title="Rewrite with Cerberus">🐺</button>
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
    const topCandidate = rect.bottom + VIEWPORT_PADDING;
    const leftCandidate = rect.right - 34;
    const top = Math.min(Math.max(topCandidate, VIEWPORT_PADDING), window.innerHeight - 42);
    const left = Math.min(Math.max(leftCandidate, VIEWPORT_PADDING), window.innerWidth - 42);

    this.host.style.top = `${top}px`;
    this.host.style.left = `${left}px`;
  }
}
