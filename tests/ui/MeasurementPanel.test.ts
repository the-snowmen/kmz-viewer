import { describe, expect, it, vi } from 'vitest';
import { MeasurementPanel } from '../../src/ui/MeasurementPanel.ts';

describe('MeasurementPanel', () => {
  it('opens in distance mode and closes without preserving geometry', () => {
    const root = document.createElement('section');
    root.hidden = true;
    const toggle = document.createElement('button');
    const callbacks = {
      onModeChange: vi.fn(),
      onUndo: vi.fn(),
      onFinish: vi.fn(),
      onClear: vi.fn(),
    };
    new MeasurementPanel(root, toggle, callbacks);

    toggle.click();
    expect(root.hidden).toBe(false);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(callbacks.onModeChange).toHaveBeenLastCalledWith('distance');

    (root.querySelector('[aria-label="Close measurement tool"]') as HTMLButtonElement).click();
    expect(root.hidden).toBe(true);
    expect(callbacks.onModeChange).toHaveBeenLastCalledWith(null);
  });

  it('renders a live distance and enables editing actions', () => {
    const { root, panel } = setup();

    panel.render({
      mode: 'distance',
      coordinates: [
        [0, 0],
        [1, 0],
      ],
      finished: false,
    });

    expect(root.textContent).toContain('111.2 km');
    expect(root.textContent).toContain('2 points');
    expect(button(root, 'Undo point').disabled).toBe(false);
    expect(button(root, 'Finish').disabled).toBe(false);
  });

  it('switches to area and shows area plus perimeter', () => {
    const { root, panel, callbacks } = setup();
    button(root, 'Area').click();
    expect(callbacks.onModeChange).toHaveBeenLastCalledWith('area');

    panel.render({
      mode: 'area',
      coordinates: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      finished: true,
    });

    expect(root.textContent).toContain('km²');
    expect(root.textContent).toContain('perimeter');
    expect(root.textContent).toContain('Finished');
    expect(button(root, 'Finish').disabled).toBe(true);
  });

  it('wires undo, finish, and clear actions', () => {
    const { root, panel, callbacks } = setup();
    panel.render({
      mode: 'distance',
      coordinates: [
        [0, 0],
        [1, 0],
      ],
      finished: false,
    });

    button(root, 'Undo point').click();
    button(root, 'Finish').click();
    button(root, 'Clear').click();

    expect(callbacks.onUndo).toHaveBeenCalledOnce();
    expect(callbacks.onFinish).toHaveBeenCalledOnce();
    expect(callbacks.onClear).toHaveBeenCalledOnce();
  });
});

function setup(): {
  root: HTMLElement;
  panel: MeasurementPanel;
  callbacks: {
    onModeChange: ReturnType<typeof vi.fn>;
    onUndo: ReturnType<typeof vi.fn>;
    onFinish: ReturnType<typeof vi.fn>;
    onClear: ReturnType<typeof vi.fn>;
  };
} {
  const root = document.createElement('section');
  root.hidden = true;
  const toggle = document.createElement('button');
  const callbacks = { onModeChange: vi.fn(), onUndo: vi.fn(), onFinish: vi.fn(), onClear: vi.fn() };
  return { root, panel: new MeasurementPanel(root, toggle, callbacks), callbacks };
}

function button(root: HTMLElement, label: string): HTMLButtonElement {
  const match = [...root.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === label,
  );
  if (!match) throw new Error(`Missing ${label} button`);
  return match;
}
