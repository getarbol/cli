import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sealedStore, systemKeyStore } from '../src/storage';
import type { KeyStore } from '../src/storage';

const temporary: string[] = [];
afterAll(async () => {
  await Promise.all(temporary.map((path) => rm(path, { recursive: true, force: true })));
});
/** One environment's directory under a root of its own, as ~/.arbol/<environment>. */
async function directory(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'arbol-cli-storage-'));
  temporary.push(root);
  const path = join(root, 'environment');
  await mkdir(path);
  return path;
}
/** An OS store in memory. `replacing` stores as libsecret does: a second create replaces the first. */
function memoryKeys(
  initial: string | null = null,
  replacing = false
): KeyStore & { reads: number; creates: number } {
  let key = initial;
  return {
    reads: 0,
    creates: 0,
    async read() {
      this.reads += 1;
      return key;
    },
    async create(hex) {
      this.creates += 1;
      key = replacing ? hex : (key ?? hex);
    },
  };
}
const ONE = 'a'.repeat(64);
const TWO = 'b'.repeat(64);

describe('sealed sessions', () => {
  test('round-trip in an owner-only file that holds no plaintext, asking the OS for the key once', async () => {
    const dir = await directory();
    const keys = memoryKeys();
    const store = sealedStore(dir, keys);
    expect(await store.get(ONE)).toBeNull();
    await store.set(ONE, '{"accessToken":"secret-access"}');
    await store.set(ONE, '{"accessToken":"secret-rotated"}');
    expect(await store.get(ONE)).toBe('{"accessToken":"secret-rotated"}');
    const file = join(dir, `${ONE}.session`);
    expect((await readFile(file, 'utf-8')).includes('secret')).toBe(false);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readdir(dir)).toEqual([`${ONE}.session`]);
    // Read, read again under the creation lock, create, read back: then never again in this process.
    expect(keys.creates).toBe(1);
    expect(keys.reads).toBe(3);
    await store.delete(ONE);
    await store.delete(ONE);
    expect(await store.get(ONE)).toBeNull();
  });

  test('a file moved to another profile, altered, or sealed under another key reads as absent', async () => {
    const dir = await directory();
    const store = sealedStore(dir, memoryKeys());
    await store.set(ONE, 'one');
    await rename(join(dir, `${ONE}.session`), join(dir, `${TWO}.session`));
    expect(await store.get(TWO)).toBeNull();
    await store.set(ONE, 'one');
    const sealed = JSON.parse(await readFile(join(dir, `${ONE}.session`), 'utf-8'));
    await writeFile(
      join(dir, `${ONE}.session`),
      JSON.stringify({ ...sealed, data: Buffer.from('two').toString('base64') })
    );
    expect(await store.get(ONE)).toBeNull();
    await store.set(ONE, 'one');
    expect(await sealedStore(dir, memoryKeys(TWO)).get(ONE)).toBeNull();
  });

  test('a key missing while sessions exist is never replaced', async () => {
    const dir = await directory();
    await sealedStore(dir, memoryKeys()).set(ONE, 'one');
    // The OS store lost the key, or could not answer: a new one would orphan every saved session.
    const lost = memoryKeys();
    await expect(sealedStore(dir, lost).get(ONE)).rejects.toThrow('missing from the OS credential store');
    expect(lost.creates).toBe(0);
  });

  test('names must be credential keys, never paths', async () => {
    const store = sealedStore(await directory(), memoryKeys());
    await expect(store.get('../active')).rejects.toThrow('Invalid credential key');
    await expect(store.set(`${ONE}/x`, 'v')).rejects.toThrow('Invalid credential key');
  });

  test('concurrent first use agrees on one key, and a failed read is retried', async () => {
    const dir = await directory();
    // As libsecret does, a second create would replace the first key: the lock prevents it.
    const keys = memoryKeys(null, true);
    const stores = [sealedStore(dir, keys), sealedStore(dir, keys)];
    await Promise.all(stores.map((store, index) => store.set(index ? TWO : ONE, String(index))));
    expect(await stores[1]?.get(ONE)).toBe('0');
    let fail = true;
    const flaky: KeyStore = {
      read: async () => {
        if (fail) {
          fail = false;
          throw new Error('keychain locked');
        }
        return ONE;
      },
      create: async () => undefined,
    };
    const store = sealedStore(dir, flaky);
    await expect(store.get(ONE)).rejects.toThrow('keychain locked');
    expect(await store.get(ONE)).toBeNull();
  });
});

test.skipIf(process.platform === 'win32')(
  'Linux reads no key only when secret-tool says so; any other failure is an error',
  async () => {
    const bin = await mkdtemp(join(tmpdir(), 'arbol-secret-tool-'));
    temporary.push(bin);
    // secret-tool's answers: 0 with the secret, 1 with nothing for no item, anything else a failure.
    await writeFile(
      join(bin, 'secret-tool'),
      `#!/bin/sh
case "$FAKE_SECRET_TOOL" in
  present) printf '%s' '${ONE}' ;;
  absent) exit 1 ;;
  locked) echo 'Cannot unlock the keyring' >&2; exit 1 ;;
  crashed) exit 2 ;;
esac
`
    );
    await chmod(join(bin, 'secret-tool'), 0o755);
    const environment = { PATH: process.env.PATH, FAKE_SECRET_TOOL: process.env.FAKE_SECRET_TOOL };
    process.env.PATH = `${bin}:${process.env.PATH}`;
    try {
      const keys = systemKeyStore('linux');
      process.env.FAKE_SECRET_TOOL = 'present';
      expect(await keys.read()).toBe(ONE);
      process.env.FAKE_SECRET_TOOL = 'absent';
      expect(await keys.read()).toBeNull();
      process.env.FAKE_SECRET_TOOL = 'locked';
      await expect(keys.read()).rejects.toThrow('Cannot unlock the keyring');
      process.env.FAKE_SECRET_TOOL = 'crashed';
      await expect(keys.read()).rejects.toThrow('exit 2');
    } finally {
      process.env.PATH = environment.PATH;
      if (environment.FAKE_SECRET_TOOL === undefined) {
        delete process.env.FAKE_SECRET_TOOL;
      } else {
        process.env.FAKE_SECRET_TOOL = environment.FAKE_SECRET_TOOL;
      }
    }
  }
);

// The real macOS store, against a throwaway keychain: created and read by /usr/bin/security with no
// prompt. Opt-in (ARBOL_TEST_MACOS_KEYCHAIN=1): creating a keychain adds it to the user's search list
// until the test deletes it.
test.skipIf(process.platform !== 'darwin' || !process.env.ARBOL_TEST_MACOS_KEYCHAIN)(
  'macOS keeps the key through /usr/bin/security',
  async () => {
    const dir = await directory();
    const keychain = join(dir, 'test.keychain-db');
    execFileSync('/usr/bin/security', ['create-keychain', '-p', 'test', keychain]);
    try {
      execFileSync('/usr/bin/security', ['unlock-keychain', '-p', 'test', keychain]);
      const keys = systemKeyStore('darwin', keychain);
      expect(await keys.read()).toBeNull();
      await keys.create(ONE);
      await keys.create(TWO);
      expect(await keys.read()).toBe(ONE);
      const store = sealedStore(dir, keys);
      await store.set(TWO, 'session');
      expect(await sealedStore(dir, systemKeyStore('darwin', keychain)).get(TWO)).toBe('session');
    } finally {
      execFileSync('/usr/bin/security', ['delete-keychain', keychain]);
    }
  }
);
