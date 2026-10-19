import { describe, expect, test } from 'bun:test';

import { forOpenapi, highest, next } from '../generation/release';

const before = ['0.0.0-stage', '1.20261017.200040', '1.20261018.213455', '1.20261019.5745'];

describe('next', () => {
  test('starts the 2.x line at 2.1.0, whatever the bump', () => {
    expect(next(before, 'minor')).toBe('2.1.0');
    expect(next(before, 'patch')).toBe('2.1.0');
    expect(next(before, 'major')).toBe('2.1.0');
    expect(next([], 'minor')).toBe('2.1.0');
  });

  test('raises the highest published version', () => {
    const published = [...before, '2.1.0', '2.10.0', '2.9.3', '3.0.0-rc.1'];
    expect(next(published, 'minor')).toBe('2.11.0');
    expect(next(published, 'patch')).toBe('2.10.1');
    expect(next(published, 'major')).toBe('3.0.0');
  });
});

describe('highest', () => {
  test('compares numerically and skips pre-releases', () => {
    expect(highest(['2.9.0', '2.10.0', '10.0.0-rc.1', '01.2.3'])).toBe('2.10.0');
    expect(highest(['0.0.0-stage'])).toBeUndefined();
  });
});

describe('forOpenapi', () => {
  const sha256 = 'a'.repeat(64);
  const generated = (hash: string) => ({ arbol: { openapi: { release: '1.20261019.4056', sha256: hash } } });

  test('picks the highest version generated from that content', () => {
    const packument = {
      versions: {
        '1.20261019.4056': {},
        '2.1.0': generated(sha256),
        '2.2.0': generated(sha256),
        '2.3.0': generated('b'.repeat(64)),
        '2.4.0-rc.1': generated(sha256),
      },
    };
    expect(forOpenapi(packument, sha256)).toBe('2.2.0');
  });

  test('finds nothing before the SDK has a release for it', () => {
    expect(forOpenapi({ versions: { '1.20261019.4056': {}, '2.1.0': generated('b'.repeat(64)) } }, sha256)).toBeUndefined();
    expect(forOpenapi({}, sha256)).toBeUndefined();
  });
});
