import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Profiles } from '../src/profiles';
import type { Profile } from '../src/profiles';

const temporary: string[] = [];
afterAll(async () => {
  await Promise.all(temporary.map((path) => rm(path, { recursive: true, force: true })));
});

/** Each test owns a private home directory. */
async function profiles() {
  const root = await mkdtemp(join(tmpdir(), 'arbol-profiles-'));
  temporary.push(root);
  return { root, registry: new Profiles({ root }) };
}

const LOGIN: Profile = {
  kind: 'login',
  auth: {
    issuer: 'https://api.workos.com/user_management/client_01ENVIRONMENT',
    clientId: 'client_01ARBOLCLI',
    api: 'https://api.getarbol.com',
  },
};
describe('profiles', () => {
  test('the first profile saved is the default, until another is chosen', async () => {
    const { registry } = await profiles();
    expect(await registry.list()).toEqual([]);
    await registry.save('work', LOGIN);
    await registry.save('second', LOGIN);
    expect(await registry.defaultName()).toBe('work');
    await registry.setDefault('second');
    expect((await registry.list()).map(({ name, isDefault }) => [name, isDefault])).toEqual([
      ['second', true],
      ['work', false],
    ]);
    await expect(registry.setDefault('nobody')).rejects.toThrow('There is no profile nobody');
  });

  test('keeps a private WorkOS registry and leaves previous credentials untouched', async () => {
    const { root, registry } = await profiles();
    const previous = join(root, 'config.json');
    const fixture = JSON.stringify({ formatVersion: 1, default: 'work', profiles: {
      work: { kind: 'api-key', keyId: 'fixture' },
      old: { kind: 'login', auth: { ...LOGIN.auth, issuer: 'https://old.invalid' } },
    } });
    await writeFile(previous, fixture);
    expect(await registry.list()).toEqual([]);
    expect(await registry.get('work')).toBeNull();
    await registry.save('work', LOGIN);
    const file = join(root, 'workos.json');
    expect(JSON.parse(await readFile(file, 'utf-8')).profiles).toEqual({ work: LOGIN });
    if (process.platform !== 'win32') {
      expect((await stat(file)).mode & 0o777).toBe(0o600);
    }
    await registry.remove('work');
    expect(await registry.defaultName()).toBeNull();
    expect(await readFile(previous, 'utf-8')).toBe(fixture);
    await writeFile(file, fixture);
    await expect(registry.list()).rejects.toThrow('not an Arbol CLI configuration');
  });

  test('a profile name is lowercase letters, digits, - and _', async () => {
    const { registry } = await profiles();
    await expect(registry.save('Work Laptop', LOGIN)).rejects.toThrow('is not a profile name');
    await expect(registry.get('../escape')).rejects.toThrow('is not a profile name');
    await registry.save('staging-team_2', LOGIN);
    expect(await registry.get('staging-team_2')).toEqual(LOGIN);
  });
});
