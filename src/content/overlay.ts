const HOST_ID = 'cerberus-ai-writer-overlay';
const FIXED_OFFSET = 24;

export interface OverlayShowOptions {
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
          .wrap {
            display: inline-flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 10px;
            font-family: ui-sans-serif, system-ui, sans-serif;
          }
          button {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            min-width: 156px;
            min-height: 56px;
            padding: 0 16px;
            border: 3px solid #13081f;
            border-radius: 16px;
            background: linear-gradient(135deg, #f97316, #dc2626 55%, #7f1d1d);
            box-shadow: 0 14px 32px rgba(0, 0, 0, 0.42);
            color: #ffffff;
            cursor: pointer;
            font-size: 17px;
            font-weight: 800;
            letter-spacing: 0.02em;
            line-height: 1;
            text-transform: none;
          }
          button:hover, button:focus-visible {
            outline: 3px solid #fff;
            outline-offset: 2px;
            filter: brightness(1.06);
          }
          button[aria-busy="true"] { cursor: wait; opacity: 0.72; }
          .icon {
            width: 28px;
            height: 28px;
            flex: 0 0 auto;
            image-rendering: pixelated;
          }
          .label {
            display: inline-flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 3px;
          }
          .label strong {
            font-size: 17px;
            font-weight: 900;
          }
          .label small {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            opacity: 0.88;
            text-transform: uppercase;
          }
          .status {
            max-width: 240px;
            color: #fff;
            background: #4a1632;
            border: 2px solid #250816;
            border-radius: 8px;
            padding: 8px 10px;
            font-size: 12px;
            font-weight: 600;
            box-shadow: 0 8px 18px rgba(0, 0, 0, 0.25);
          }
          .status:empty { display: none; }
        </style>
        <span class="wrap">
          <button type="button" aria-label="Rewrite with Cerberus" title="Rewrite with Cerberus">
            <svg class="icon" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
              <rect x="4" y="0" width="2" height="2" fill="#2b1a13"/>
              <rect x="10" y="0" width="2" height="2" fill="#2b1a13"/>
              <rect x="1" y="2" width="4" height="3" fill="#2b1a13"/>
              <rect x="6" y="2" width="4" height="3" fill="#2b1a13"/>
              <rect x="11" y="2" width="4" height="3" fill="#2b1a13"/>
              <rect x="2" y="3" width="2" height="1" fill="#fca5a5"/>
              <rect x="12" y="3" width="2" height="1" fill="#fca5a5"/>
              <rect x="0" y="5" width="16" height="5" fill="#7c3f20"/>
              <rect x="1" y="6" width="14" height="3" fill="#a8551d"/>
              <rect x="2" y="10" width="3" height="3" fill="#7c3f20"/>
              <rect x="6" y="10" width="4" height="4" fill="#7c3f20"/>
              <rect x="11" y="10" width="3" height="3" fill="#7c3f20"/>
              <rect x="3" y="6" width="1" height="1" fill="#ffffff"/>
              <rect x="7" y="6" width="1" height="1" fill="#ffffff"/>
              <rect x="12" y="6" width="1" height="1" fill="#ffffff"/>
              <rect x="3" y="7" width="1" height="1" fill="#111827"/>
              <rect x="7" y="7" width="1" height="1" fill="#111827"/>
              <rect x="12" y="7" width="1" height="1" fill="#111827"/>
              <rect x="3" y="9" width="1" height="1" fill="#111827"/>
              <rect x="7" y="8" width="2" height="2" fill="#111827"/>
              <rect x="12" y="9" width="1" height="1" fill="#111827"/>
              <rect x="4" y="10" width="1" height="1" fill="#f5d0a9"/>
              <rect x="6" y="11" width="4" height="1" fill="#f5d0a9"/>
              <rect x="11" y="10" width="1" height="1" fill="#f5d0a9"/>
              <rect x="7" y="12" width="2" height="1" fill="#dc2626"/>
            </svg>
            <span class="label"><strong>Cerberus</strong><small>Rewrite</small></span>
          </button>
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
    this.host.style.right = `${FIXED_OFFSET}px`;
    this.host.style.bottom = `${FIXED_OFFSET}px`;
    this.host.style.top = 'auto';
    this.host.style.left = 'auto';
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

  private activate(_trigger: string): void {
    if (this.button.disabled) {
      return;
    }

    this.onActivate?.();
  }
}
