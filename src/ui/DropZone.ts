import { el } from './dom.ts';

export interface DropZoneCallbacks {
  onFile: (file: File) => void;
  onUrl: (url: string) => void;
  /** When set (desktop app), the Open button uses this native dialog instead. */
  nativeOpen?: () => void;
}

/** File intake: drag-and-drop, a file picker, and a load-from-URL box. */
export class DropZone {
  constructor(
    private readonly container: HTMLElement,
    private readonly cb: DropZoneCallbacks,
  ) {
    this.render();
    this.wireGlobalDrag();
  }

  private render(): void {
    const input = el('input', {
      type: 'file',
      accept: '.kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz',
      class: 'dz-input',
      onchange: () => {
        const file = input.files?.[0];
        if (file) this.cb.onFile(file);
        input.value = '';
      },
    }) as HTMLInputElement;

    const pickButton = el(
      'button',
      {
        type: 'button',
        class: 'dz-button',
        onclick: () => (this.cb.nativeOpen ? this.cb.nativeOpen() : input.click()),
      },
      'Open .kml / .kmz',
    );

    const urlInput = el('input', {
      type: 'url',
      class: 'dz-url',
      placeholder: 'https://…/file.kmz',
    }) as HTMLInputElement;
    const urlButton = el(
      'button',
      {
        type: 'button',
        class: 'dz-url-button',
        onclick: () => {
          const url = urlInput.value.trim();
          if (url) this.cb.onUrl(url);
        },
      },
      'Load URL',
    );
    urlInput.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' && urlInput.value.trim()) {
        this.cb.onUrl(urlInput.value.trim());
      }
    });

    const hint = el('p', { class: 'dz-hint' }, 'Drag a file anywhere, or');

    this.container.append(
      el('div', { class: 'dz' }, hint, pickButton, input, el('div', { class: 'dz-url-row' }, urlInput, urlButton)),
    );
  }

  private wireGlobalDrag(): void {
    const body = document.body;
    const onOver = (e: DragEvent): void => {
      e.preventDefault();
      body.classList.add('dragging');
    };
    const onLeave = (e: DragEvent): void => {
      if (e.relatedTarget === null) body.classList.remove('dragging');
    };
    const onDrop = (e: DragEvent): void => {
      e.preventDefault();
      body.classList.remove('dragging');
      const file = e.dataTransfer?.files?.[0];
      if (file) this.cb.onFile(file);
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
  }
}
