import { describe, expect, it } from 'vitest';
import { legacyRedirect, parse } from '../../src/router.js';

const loc = (url) => {
  const u = new URL(url, 'https://alphadroid.org');
  return { pathname: u.pathname, hash: u.hash, search: u.search };
};

describe('parse', () => {
  it('maps paths to views', () => {
    expect(parse('/')).toEqual({ name: 'home' });
    expect(parse('/devices')).toEqual({ name: 'devices' });
    expect(parse('/devices/')).toEqual({ name: 'devices' });
    expect(parse('/devices/grus')).toEqual({ name: 'devices', codename: 'grus' });
    expect(parse('/nope').name).toBe('notfound');
  });
});

describe('legacyRedirect (old hash URLs keep working)', () => {
  it.each([
    ['/#devices?codename=grus', '/devices/grus'],
    ['/#devices?codename=RMX3461', '/devices/RMX3461'],
    ['/#devices', '/devices'],
    ['/#home', '/'],
    ['/home', '/'],
    ['/home#features', '/'],
    ['/#features', '/'],
    ['/#screenshots', '/'],
    ['/#download', '/devices'],
  ])('%s -> %s', (from, to) => expect(legacyRedirect(loc(from))).toBe(to));

  it('leaves current URLs alone', () => {
    for (const u of ['/', '/#latest', '/devices', '/devices/grus?q=x']) {
      expect(legacyRedirect(loc(u))).toBeNull();
    }
  });
});
