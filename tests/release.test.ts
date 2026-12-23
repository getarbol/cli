import { describe, expect, test } from 'bun:test';

import { highest, next } from '../generation/release';

const before = ['0.0.0-stage', '1.20261017.200040', '1.20261018.213455', '1.20261019.5745'];

describe('next', () => {
  test('starts at 6.0.0, above every lower version of the name, whatever the bump', () => {
    for (const published of [[], before, [...before, '5.47.0', '6.0.0-rc.1']]) {
      expect(next(published, 'minor')).toBe('6.0.0');
      expect(next(published, 'patch')).toBe('6.0.0');
      expect(next(published, 'major')).toBe('6.0.0');
    }
  });

  test('raises the highest published version', () => {
    const published = [...before, '6.1.0', '6.10.0', '6.9.3', '7.0.0-rc.1'];
    expect(next(published, 'minor')).toBe('6.11.0');
    expect(next(published, 'patch')).toBe('6.10.1');
    expect(next(published, 'major')).toBe('7.0.0');
  });
});

describe('highest', () => {
  test('compares numerically and skips pre-releases', () => {
    expect(highest(['2.9.0', '2.10.0', '10.0.0-rc.1', '01.2.3'])).toBe('2.10.0');
    expect(highest(['0.0.0-stage'])).toBeUndefined();
  });
});
