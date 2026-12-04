import { describe, expect, it } from 'vitest';
import { AboutPanel, COMPATIBILITY_ISSUE_URL } from '../../src/ui/AboutPanel.ts';
import { APP_VERSION } from '../../src/app/release.ts';

describe('AboutPanel', () => {
  it('states supported and unsupported scope and links to compatibility reporting', () => {
    const root = document.createElement('div');
    const panel = new AboutPanel(root);
    panel.open();

    expect(root.textContent).toContain('Supported');
    expect(root.textContent).toContain('Not supported');
    expect(root.textContent).toContain('does not replace Google Earth Pro');
    expect(root.textContent).toContain('a tool to measure distance and area');
    expect(root.textContent).toContain(`Version ${APP_VERSION}`);
    expect(root.textContent).toContain('What’s new');
    expect(root.textContent).toContain('First public beta');
    const report = root.querySelector('a') as HTMLAnchorElement;
    expect(report.href).toBe(COMPATIBILITY_ISSUE_URL);
    expect(report.rel).toContain('noopener');
  });
});
