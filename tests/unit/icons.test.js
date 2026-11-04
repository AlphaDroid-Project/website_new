import { describe, expect, it } from 'vitest';
import { icon } from '../../src/ui/icons.js';

describe('icon', () => {
  it('keeps inner shape sizes and sets the root class', () => {
    const svg = icon('copy', 'x');
    expect(svg.startsWith('<svg class="icon x" aria-hidden="true"')).toBe(true);
    expect(svg).toMatch(/<rect[^>]*width="14"/);
    expect(svg.match(/<svg[^>]*>/)[0]).not.toMatch(/\swidth=/);
  });
  it('has the GitHub mark and throws on unknown names', () => {
    expect(icon('github')).toContain('viewBox="0 0 16 16"');
    expect(() => icon('nope')).toThrow();
  });
});
