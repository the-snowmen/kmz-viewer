import { describe, expect, it } from 'vitest';
import { sanitizeHtml } from '../../src/security/sanitizeHtml.ts';

describe('sanitizeHtml', () => {
  it('strips <script> tags', () => {
    const out = sanitizeHtml('<p>ok</p><script>alert(1)</script>');
    expect(out).toContain('<p>ok</p>');
    expect(out.toLowerCase()).not.toContain('<script');
  });

  it('removes inline event handlers', () => {
    const out = sanitizeHtml('<img src="x" onerror="alert(1)">');
    expect(out.toLowerCase()).not.toContain('onerror');
  });

  it('blocks javascript: hrefs', () => {
    const out = sanitizeHtml('<a href="javascript:alert(1)">x</a>');
    expect(out.toLowerCase()).not.toContain('javascript:');
  });

  it('keeps benign tables and links, forcing safe rel/target', () => {
    const out = sanitizeHtml('<table><tr><td>1</td></tr></table><a href="https://ok.test">link</a>');
    expect(out).toContain('<table>');
    expect(out).toContain('href="https://ok.test"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('target="_blank"');
  });
});
