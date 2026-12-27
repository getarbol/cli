import { describe, expect, test } from 'bun:test';

import { highest, next } from '../generation/release';

const before = ['0.0.0-stage', '1.20261017.200040', '6.16.0', '7.0.0'];

describe('next', () => {
  test('starts at 0.0.1, whatever was published with other numbers', () => {
    expect(next([])).toBe('0.0.1');
    expect(next(before)).toBe('0.0.1');
  });

  test('raises the last number alone', () => {
    expect(next([...before, '0.0.1'])).toBe('0.0.2');
    expect(next([...before, '0.0.9', '0.0.10', '0.0.2'])).toBe('0.0.11');
  });
});

describe('highest', () => {
  test('compares numerically and skips every version that is not 0.0.x', () => {
    expect(highest(['0.0.9', '0.0.10', '0.0.11-rc.1', '0.0.012', '0.1.0', '7.0.0'])).toBe('0.0.10');
    expect(highest(before)).toBeUndefined();
  });
});
