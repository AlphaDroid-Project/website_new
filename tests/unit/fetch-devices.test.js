import { describe, expect, it } from 'vitest';
import { sameDeviceData } from '../../scripts/fetch-devices.mjs';

describe('sameDeviceData', () => {
  const a = [
    { name: 'b.json', data: { response: [{ v: 1 }] }, sha: '1', lastModified: 'x' },
    { name: 'a.json', data: { response: [] }, sha: '2' },
  ];
  it('ignores order and fetch metadata', () => {
    const b = [
      { name: 'a.json', data: { response: [] }, sha: 'zzz' },
      { name: 'b.json', data: { response: [{ v: 1 }] }, lastModified: 'y' },
    ];
    expect(sameDeviceData(a, b)).toBe(true);
  });
  it('detects data changes and removed devices', () => {
    expect(sameDeviceData(a, [a[0], { ...a[1], data: { response: [{ v: 2 }] } }])).toBe(false);
    expect(sameDeviceData(a, [a[0]])).toBe(false);
  });
});
