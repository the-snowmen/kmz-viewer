import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenDialog } from '../../src/ui/OpenDialog.ts';

describe('OpenDialog', () => {
  beforeEach(() => document.body.replaceChildren());

  it('shows remote links for confirmation without loading them', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const onUrl = vi.fn();
    const dialog = new OpenDialog(root, { onFile: vi.fn(), onUrl, onDemo: vi.fn() });
    dialog.openRemoteConfirmation('https://example.test/map.kmz');
    const input = root.querySelector<HTMLInputElement>('input[type="url"]');
    expect(input?.value).toBe('https://example.test/map.kmz');
    expect(root.textContent).toContain('Review the address');
    expect(onUrl).not.toHaveBeenCalled();
  });

  it('loads the bundled demo only after the demo action', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const onDemo = vi.fn();
    const dialog = new OpenDialog(root, { onFile: vi.fn(), onUrl: vi.fn(), onDemo });
    dialog.open();
    const button = [...root.querySelectorAll('button')].find((item) => item.textContent?.includes('Explore the demo'));
    button?.click();
    expect(onDemo).toHaveBeenCalledOnce();
  });
});
