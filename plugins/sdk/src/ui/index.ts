/**
 * 插件共享 UI 组件（Web Components + Shadow DOM）。
 *
 * 只消费宿主发下来的 CSS 变量，不读取宿主 class，也不要求插件使用某个框架。
 * 插件可以只 import 需要的类，或者 `import '@tunehub/plugin-sdk/ui'` 一次注册全部。
 */

const BASE = `
  *, *::before, *::after { box-sizing: border-box; }
  :host { color: var(--text, #e7e9ee); font-family: inherit; }
`;

function define(name: string, ctor: CustomElementConstructor): void {
  if (!customElements.get(name)) customElements.define(name, ctor);
}

function boolAttr(el: Element, name: string): boolean {
  return el.hasAttribute(name);
}

class ThButton extends HTMLElement {
  static observedAttributes = ['disabled', 'type'];

  private readonly button: HTMLButtonElement;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: inline-flex; vertical-align: middle; }
        button {
          display: inline-flex; align-items: center; justify-content: center; gap: var(--sp-2, 8px);
          height: var(--h-md, 34px); padding: 0 var(--sp-4, 16px);
          border: 1px solid var(--border, #2e3238); border-radius: var(--r-md, 8px);
          background: var(--surface, #1f2126); color: var(--text, #e7e9ee);
          font: inherit; font-size: var(--fs-sm, 13px); font-weight: var(--fw-medium, 500);
          cursor: pointer; transition: background .15s, border-color .15s, color .15s, opacity .15s;
          white-space: nowrap;
        }
        button:hover:not(:disabled) { background: var(--surface-2, #272a30); }
        button:focus-visible { outline: none; box-shadow: var(--ring, 0 0 0 3px rgba(240,90,90,.24)); }
        :host([size='sm']) button { height: var(--h-sm, 28px); padding: 0 var(--sp-3, 12px); font-size: var(--fs-xs, 12px); }
        :host([size='lg']) button { height: var(--h-lg, 40px); padding: 0 var(--sp-5, 20px); font-size: var(--fs-md, 14px); }
        :host([variant='primary']) button { background: var(--accent, #f05a5a); border-color: transparent; color: #fff; font-weight: var(--fw-semibold, 600); }
        :host([variant='primary']) button:hover:not(:disabled) { background: var(--accent-strong, #ec4141); }
        :host([variant='ghost']) button { background: transparent; border-color: transparent; color: var(--text-2, #a3a9b4); }
        :host([variant='ghost']) button:hover:not(:disabled) { background: var(--surface-2, #272a30); color: var(--text, #e7e9ee); }
        :host([variant='danger']) button { background: transparent; border-color: var(--danger, #f87171); color: var(--danger, #f87171); }
        :host([variant='danger']) button:hover:not(:disabled) { background: var(--danger-weak, #3b2020); }
        button:disabled { opacity: .4; cursor: not-allowed; }
      </style>
      <button part="button" type="button"><slot></slot></button>
    `;
    this.button = root.querySelector('button')!;
  }

  get disabled(): boolean {
    return boolAttr(this, 'disabled');
  }

  set disabled(value: boolean) {
    this.toggleAttribute('disabled', value);
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.button) return;
    if (name === 'disabled') this.button.disabled = value !== null;
    if (name === 'type' && (value === 'submit' || value === 'reset' || value === 'button')) {
      this.button.type = value;
    }
  }
}

class ThIconButton extends HTMLElement {
  static observedAttributes = ['disabled', 'label'];

  private readonly button: HTMLButtonElement;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: inline-flex; }
        button {
          display: inline-flex; align-items: center; justify-content: center;
          width: var(--h-md, 34px); height: var(--h-md, 34px); padding: 0;
          border: 1px solid var(--border, #2e3238); border-radius: var(--r-md, 8px);
          background: var(--surface, #1f2126); color: var(--text-2, #a3a9b4);
          font: inherit; font-size: 16px; cursor: pointer; transition: background .15s, color .15s;
        }
        button:hover:not(:disabled) { background: var(--surface-2, #272a30); color: var(--text, #e7e9ee); }
        button:focus-visible { outline: none; box-shadow: var(--ring, 0 0 0 3px rgba(240,90,90,.24)); }
        :host([size='sm']) button { width: var(--h-sm, 28px); height: var(--h-sm, 28px); }
        :host([variant='ghost']) button { background: transparent; border-color: transparent; }
        :host([variant='ghost']) button:hover:not(:disabled) { background: var(--surface-2, #272a30); }
        button:disabled { opacity: .4; cursor: not-allowed; }
      </style>
      <button part="button" type="button"><slot></slot></button>
    `;
    this.button = root.querySelector('button')!;
    this.addEventListener('click', (event) => {
      if (this.disabled) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    });
  }

  get disabled(): boolean {
    return boolAttr(this, 'disabled');
  }

  set disabled(value: boolean) {
    this.toggleAttribute('disabled', value);
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.button) return;
    if (name === 'disabled') this.button.disabled = value !== null;
    if (name === 'label') this.button.setAttribute('aria-label', value ?? '');
  }
}

class ThInput extends HTMLElement {
  static observedAttributes = ['placeholder', 'type', 'value', 'disabled', 'readonly'];

  private readonly input: HTMLInputElement;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: block; }
        input {
          width: 100%; height: var(--h-md, 34px); padding: 0 var(--sp-3, 12px);
          border: 1px solid var(--border, #2e3238); border-radius: var(--r-md, 8px);
          background: var(--surface, #1f2126); color: var(--text, #e7e9ee);
          font: inherit; font-size: var(--fs-sm, 13px); outline: none;
          transition: border-color .15s, box-shadow .15s;
        }
        input::placeholder { color: var(--text-3, #717784); }
        input:focus { border-color: var(--accent, #f05a5a); box-shadow: var(--ring, 0 0 0 3px rgba(240,90,90,.24)); }
        input:disabled { opacity: .45; }
      </style>
      <input part="input" />
    `;
    this.input = root.querySelector('input')!;
    this.input.addEventListener('input', () => {
      this.setAttribute('value', this.input.value);
      this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    });
    this.input.addEventListener('change', () => {
      this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    });
  }

  get value(): string {
    return this.input.value;
  }

  set value(value: string) {
    this.input.value = value;
    this.setAttribute('value', value);
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.input) return;
    if (name === 'placeholder') this.input.placeholder = value ?? '';
    if (name === 'type') this.input.type = value || 'text';
    if (name === 'disabled') this.input.disabled = value !== null;
    if (name === 'readonly') this.input.readOnly = value !== null;
    if (name === 'value' && this.input.value !== (value ?? '')) this.input.value = value ?? '';
  }
}

class ThSelect extends HTMLElement {
  static observedAttributes = ['disabled'];

  private readonly select: HTMLSelectElement;
  private items: Array<{ value: string; label: string }> = [];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: block; }
        select {
          width: 100%; height: var(--h-md, 34px); padding: 0 var(--sp-3, 12px);
          border: 1px solid var(--border, #2e3238); border-radius: var(--r-md, 8px);
          background: var(--surface, #1f2126); color: var(--text, #e7e9ee);
          font: inherit; font-size: var(--fs-sm, 13px); outline: none; cursor: pointer;
        }
        select:focus { border-color: var(--accent, #f05a5a); box-shadow: var(--ring, 0 0 0 3px rgba(240,90,90,.24)); }
        select:disabled { opacity: .45; cursor: not-allowed; }
      </style>
      <select part="select"></select>
    `;
    this.select = root.querySelector('select')!;
    this.select.addEventListener('change', () => {
      this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    });
  }

  get options(): Array<{ value: string; label: string }> {
    return this.items;
  }

  set options(options: Array<{ value: string; label: string }>) {
    this.items = options;
    this.select.innerHTML = '';
    for (const item of options) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      this.select.append(option);
    }
    if (this.getAttribute('value')) this.select.value = this.getAttribute('value')!;
  }

  get value(): string {
    return this.select.value;
  }

  set value(value: string) {
    this.select.value = value;
    this.setAttribute('value', value);
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.select) return;
    if (name === 'disabled') this.select.disabled = value !== null;
  }
}

class ThSwitch extends HTMLElement {
  static observedAttributes = ['checked', 'disabled'];

  private readonly button: HTMLButtonElement;
  private readonly label: HTMLElement;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: inline-flex; align-items: center; gap: var(--sp-2, 8px); cursor: pointer; }
        button {
          position: relative; width: 34px; height: 20px; padding: 0; flex: none;
          border: 0; border-radius: var(--r-full, 999px); background: var(--track, #3a3f47);
          cursor: pointer; transition: background .15s;
        }
        button::after {
          content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
          border-radius: 50%; background: var(--surface, #1f2126); transition: transform .15s;
          box-shadow: 0 1px 2px rgba(0,0,0,.35);
        }
        :host([checked]) button { background: var(--accent, #f05a5a); }
        :host([checked]) button::after { transform: translateX(14px); background: #fff; }
        button:focus-visible { outline: none; box-shadow: var(--ring, 0 0 0 3px rgba(240,90,90,.24)); }
        button:disabled { opacity: .4; cursor: not-allowed; }
        .label { font-size: var(--fs-sm, 13px); color: var(--text-2, #a3a9b4); }
        :host([checked]) .label { color: var(--text, #e7e9ee); }
      </style>
      <button part="switch" type="button" role="switch" aria-checked="false"></button>
      <span class="label" part="label"><slot></slot></span>
    `;
    this.button = root.querySelector('button')!;
    this.label = root.querySelector('.label')!;
    this.button.addEventListener('click', () => {
      if (this.disabled) return;
      const checked = !this.checked;
      this.checked = checked;
      this.dispatchEvent(new CustomEvent('change', { detail: { checked }, bubbles: true, composed: true }));
    });
  }

  get checked(): boolean {
    return boolAttr(this, 'checked');
  }

  set checked(value: boolean) {
    this.toggleAttribute('checked', value);
    this.button.setAttribute('aria-checked', String(value));
  }

  get disabled(): boolean {
    return boolAttr(this, 'disabled');
  }

  set disabled(value: boolean) {
    this.toggleAttribute('disabled', value);
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.button) return;
    if (name === 'checked') this.button.setAttribute('aria-checked', String(value !== null));
    if (name === 'disabled') this.button.disabled = value !== null;
  }
}

class ThCard extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: block; }
        .card {
          border: 1px solid var(--border, #2e3238); border-radius: var(--r-lg, 12px);
          background: var(--surface, #1f2126); padding: var(--sp-4, 16px);
          box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,.4));
        }
        :host([padding='none']) .card { padding: 0; }
      </style>
      <div class="card" part="card"><slot></slot></div>
    `;
  }
}

class ThSpinner extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display: inline-block; width: 18px; height: 18px; }
        :host([size='sm']) { width: 14px; height: 14px; }
        :host([size='lg']) { width: 26px; height: 26px; }
        .ring {
          width: 100%; height: 100%; border-radius: 50%;
          border: 2px solid var(--border, #2e3238); border-top-color: var(--accent, #f05a5a);
          animation: spin .8s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
      </style>
      <div class="ring" part="ring"></div>
    `;
  }
}

class ThDialog extends HTMLElement {
  static observedAttributes = ['open', 'title', 'width'];

  private readonly overlay: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.open) {
      event.preventDefault();
      this.close();
    }
  };

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        ${BASE}
        :host { display: contents; }
        .overlay {
          position: fixed; inset: 0; display: none; align-items: center; justify-content: center;
          padding: var(--sp-4, 16px); background: rgba(0,0,0,.5); z-index: 700;
        }
        .overlay.open { display: flex; }
        .panel {
          width: min(560px, 100%); max-height: min(80vh, 720px); display: flex; flex-direction: column;
          border: 1px solid var(--border, #2e3238); border-radius: var(--r-lg, 12px);
          background: var(--surface, #1f2126); box-shadow: var(--elev-3, 0 20px 56px rgba(0,0,0,.55));
          overflow: hidden;
        }
        header {
          display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3, 12px);
          padding: var(--sp-3, 12px) var(--sp-4, 16px); border-bottom: 1px solid var(--border, #2e3238);
        }
        h2 { margin: 0; font-size: var(--fs-lg, 16px); font-weight: var(--fw-semibold, 600); }
        button {
          width: 28px; height: 28px; border: 0; border-radius: var(--r-sm, 6px); background: transparent;
          color: var(--text-2, #a3a9b4); font-size: 18px; cursor: pointer;
        }
        button:hover { background: var(--surface-2, #272a30); color: var(--text, #e7e9ee); }
        .body { padding: var(--sp-4, 16px); overflow: auto; }
      </style>
      <div class="overlay" part="overlay">
        <div class="panel" part="panel" role="dialog" aria-modal="true">
          <header><h2 part="title"></h2><button part="close" type="button" aria-label="关闭">×</button></header>
          <div class="body" part="body"><slot></slot></div>
        </div>
      </div>
    `;
    this.overlay = root.querySelector('.overlay')!;
    this.panel = root.querySelector('.panel')!;
    this.titleEl = root.querySelector('h2')!;
    root.querySelector('button')!.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (event) => {
      if (event.target === this.overlay) this.close();
    });
  }

  get open(): boolean {
    return boolAttr(this, 'open');
  }

  set open(value: boolean) {
    this.toggleAttribute('open', value);
    this.sync();
  }

  show(): void {
    this.open = true;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new CustomEvent('close', { bubbles: true, composed: true }));
  }

  private sync(): void {
    if (!this.overlay) return;
    this.overlay.classList.toggle('open', this.open);
    if (this.open) {
      document.addEventListener('keydown', this.onKeydown);
      this.panel.focus();
    } else {
      document.removeEventListener('keydown', this.onKeydown);
    }
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.overlay) return;
    if (name === 'title') this.titleEl.textContent = value ?? '';
    if (name === 'width' && value) this.panel.style.width = value;
    if (name === 'open') this.sync();
  }
}

type ToastKind = 'info' | 'success' | 'warn' | 'error';

let toastHost: HTMLElement | null = null;

function ensureToastHost(): ShadowRoot {
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.id = 'th-toast-host';
    const root = toastHost.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .stack {
          position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
          display: flex; flex-direction: column; align-items: center; gap: 8px;
          z-index: 9999; pointer-events: none; font-family: inherit;
        }
        .toast {
          max-width: min(520px, 86vw); padding: 9px 14px; border-radius: var(--r-md, 8px);
          border: 1px solid var(--border, #2e3238); background: var(--surface-2, #272a30);
          color: var(--text, #e7e9ee); font-size: var(--fs-sm, 13px); line-height: 1.5;
          box-shadow: var(--shadow-md, 0 8px 24px rgba(0,0,0,.45));
          opacity: 0; transform: translateY(6px); transition: opacity .18s, transform .18s;
        }
        .toast.show { opacity: 1; transform: translateY(0); }
        .toast[data-kind='success'] { border-color: var(--success, #34d399); }
        .toast[data-kind='warn'] { border-color: var(--warn, #fbbf24); }
        .toast[data-kind='error'] { border-color: var(--danger, #f87171); }
      </style>
      <div class="stack"></div>
    `;
    document.body.append(toastHost);
  }
  return toastHost.shadowRoot!;
}

/** 插件内的一条轻提示，不经过宿主。 */
export function toast(message: string, kind: ToastKind = 'info', timeout = 2600): void {
  if (!document.body) return;
  const root = ensureToastHost();
  const stack = root.querySelector('.stack')!;
  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.kind = kind;
  el.textContent = message;
  stack.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  window.setTimeout(() => {
    el.classList.remove('show');
    window.setTimeout(() => el.remove(), 220);
  }, timeout);
}

define('th-button', ThButton);
define('th-icon-button', ThIconButton);
define('th-input', ThInput);
define('th-select', ThSelect);
define('th-switch', ThSwitch);
define('th-card', ThCard);
define('th-spinner', ThSpinner);
define('th-dialog', ThDialog);

export { ThButton, ThIconButton, ThInput, ThSelect, ThSwitch, ThCard, ThSpinner, ThDialog };
