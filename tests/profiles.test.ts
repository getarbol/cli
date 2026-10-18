import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SecretStore } from '../src/credentials';
import { Profiles } from '../src/profiles';
import type { Profile } from '../src/profiles';

const temporary: string[] = [];
afterAll(async () => {
  await Promise.all(temporary.map((path) => rm(path, { recursive: true, force: true })));
});

/** Profiles under a root of their own, with keys kept in memory instead of sealed. */
async function profiles() {
  const root = await mkdtemp(join(tmpdir(), 'arbol-profiles-'));
  temporary.push(root);
  const secrets = new Map<string, string>();
  const store: SecretStore = {
    get: async (key) => secrets.get(key) ?? null,
    set: async (key, value) => {
      secrets.set(key, value);
    },
    delete: async (key) => {
      secrets.delete(key);
    },
  };
  return { root, secrets, registry: new Profiles({ root, store }) };
}

const LOGIN: Profile = {
  kind: 'login',
  auth: {
    issuer: 'https://auth.getarbol.com/',
    clientId: 'cliClient01',
    audience: 'https://api.getarbol.com',
    api: 'https://api.getarbol.com',
    scopes: 'openid offline_access',
    redirectUri: 'http://127.0.0.1:43817/callback',
  },
};
const KEY = `arb_live_${'a'.repeat(20)}_${'b'.repeat(40)}`;

describe('profiles', () => {
  test('the first profile saved is the default, until another is chosen', async () => {
    const { registry } = await profiles();
    expect(await registry.list()).toEqual([]);
    await registry.save('work', LOGIN);
    await registry.save('ci', {
      kind: 'api-key',
      api: 'https://api.getarbol.com',
      keyId: 'a'.repeat(20),
      organizationId: 'org_A1b2C3d4',
      organizationName: 'Clinic',
    });
    expect(await registry.defaultName()).toBe('work');
    await registry.setDefault('ci');
    expect((await registry.list()).map(({ name, isDefault }) => [name, isDefault])).toEqual([
      ['ci', true],
      ['work', false],
    ]);
    await expect(registry.setDefault('nobody')).rejects.toThrow('There is no profile nobody');
  });

  test('an API key is sealed apart from the configuration, which holds no secret', async () => {
    const { root, secrets, registry } = await profiles();
    await registry.saveApiKey('ci', KEY);
    await registry.save('ci', {
      kind: 'api-key',
      api: 'https://api.getarbol.com',
      keyId: 'a'.repeat(20),
      organizationId: null,
      organizationName: null,
    });
    expect(await registry.apiKey('ci')).toBe(KEY);
    const config = await readFile(join(root, 'config.json'), 'utf-8');
    expect(config).not.toContain(KEY);
    if (process.platform !== 'win32') {
      expect((await stat(join(root, 'config.json'))).mode & 0o777).toBe(0o600);
    }
    // Forgetting the profile forgets its key, and the default it was.
    await registry.remove('ci');
    expect(secrets.size).toBe(0);
    expect(await registry.defaultName()).toBeNull();
    await expect(registry.apiKey('ci')).rejects.toThrow('has no saved API key');
  });

  test('a profile name is lowercase letters, digits, - and _', async () => {
    const { registry } = await profiles();
    await expect(registry.save('Work Laptop', LOGIN)).rejects.toThrow('is not a profile name');
    await expect(registry.get('../escape')).rejects.toThrow('is not a profile name');
    await registry.save('staging-bot_2', LOGIN);
    expect(await registry.get('staging-bot_2')).toEqual(LOGIN);
  });
});
