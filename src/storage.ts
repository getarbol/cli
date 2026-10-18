import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, open, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, win32 } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { SecretStore } from './credentials';

/**
 * Sessions are sealed files: AES-256-GCM under one 32-byte key per person and machine, kept by the OS.
 * The OS is asked for that key once per command and only ever written to once, when it is created, so
 * a refresh never touches the keychain. This is how Chromium and VS Code keep their secrets.
 *
 * On macOS the key is a Keychain item created and read by `/usr/bin/security`. The Keychain trusts the
 * program that created an item; a Node binary from Homebrew, nvm or fnm is signed ad hoc, so every new
 * Node meant another password prompt. `/usr/bin/security` is signed by Apple and stays trusted across
 * Node and macOS updates, as it does for `gh`. Linux uses Secret Service through `secret-tool`, and
 * Windows DPAPI through PowerShell. A secret never appears in a command line, which other users can read.
 */
export interface KeyStore {
  /** The key as 64 hex characters, or null when it was never created. */
  read: () => Promise<string | null>;
  /** Create the key; fails or leaves the other one if it already exists. */
  create: (hex: string) => Promise<void>;
}

const SERVICE = 'com.getarbol.cli';
const ACCOUNT = 'session-key';
const KEY = /^[0-9a-f]{64}$/;
const NAME = /^[a-f0-9]{64}$/;

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Run an OS tool with input on stdin. A missing tool is an error that says what to install. */
async function run(
  command: string,
  args: string[],
  input = '',
  missing = `${command} is not installed`
): Promise<Run> {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf-8').on('data', (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.setEncoding('utf-8').on('data', (chunk: string) => {
    stderr += chunk;
  });
  // A tool that is missing or exits early must not crash the CLI over its closed stdin.
  child.stdin.on('error', () => undefined);
  child.stdin.end(input);
  // Long enough for the person to unlock a locked keychain.
  const timer = setTimeout(() => child.kill(), 120_000);
  try {
    const [code] = (await once(child, 'close')) as [number | null];
    return { code, stdout, stderr };
  } catch (error) {
    throw (error as NodeJS.ErrnoException).code === 'ENOENT' ? new Error(missing) : error;
  } finally {
    clearTimeout(timer);
  }
}

function failed(what: string, result: Run): Error {
  return new Error(`${what}: ${result.stderr.trim() || `exit ${result.code}`}`);
}

/** The login keychain, or another one by path (tests use a throwaway keychain). */
const macos = (keychain?: string): KeyStore => ({
  async read() {
    const result = await run('/usr/bin/security', [
      'find-generic-password',
      '-s',
      SERVICE,
      '-a',
      ACCOUNT,
      '-w',
      ...(keychain ? [keychain] : []),
    ]);
    // 44: errSecItemNotFound.
    if (result.code === 44) {
      return null;
    }
    if (result.code !== 0) {
      throw failed('Could not read the Arbol CLI key from the Keychain', result);
    }
    return result.stdout.trim();
  },
  async create(hex) {
    // Interactive mode reads the command from stdin, keeping the key out of the process list.
    const result = await run(
      '/usr/bin/security',
      ['-i'],
      `add-generic-password -s ${SERVICE} -a ${ACCOUNT} -l "Arbol CLI" -j "Encrypts the Arbol CLI sessions in ~/.arbol" -w ${hex}${keychain ? ` ${JSON.stringify(keychain)}` : ''}\n`
    );
    // 45: errSecDuplicateItem, another command created it first.
    if (result.code !== 0 && result.code !== 45) {
      throw failed('Could not save the Arbol CLI key in the Keychain', result);
    }
  },
});

const SECRET_TOOL = 'The Arbol CLI keeps its key in Secret Service: install secret-tool (libsecret-tools)';
const linux: KeyStore = {
  async read() {
    const result = await run(
      'secret-tool',
      ['lookup', 'service', SERVICE, 'account', ACCOUNT],
      '',
      SECRET_TOOL
    );
    // secret-tool answers 1 with nothing on stderr for no such item. Anything else (a lookup this CLI
    // timed out, a keyring that could not be unlocked) is a failure, never a missing key to replace.
    if (result.code === 1 && !result.stderr.trim()) {
      return null;
    }
    if (result.code !== 0) {
      throw failed('Could not read the Arbol CLI key from Secret Service', result);
    }
    return result.stdout.trim();
  },
  async create(hex) {
    const result = await run(
      'secret-tool',
      ['store', '--label=Arbol CLI', 'service', SERVICE, 'account', ACCOUNT],
      hex,
      SECRET_TOOL
    );
    if (result.code !== 0) {
      throw failed('Could not save the Arbol CLI key in Secret Service', result);
    }
  },
};

/** Protect or unprotect base64 bytes with DPAPI for this Windows user. */
async function dpapi(operation: 'Protect' | 'Unprotect', input: string): Promise<string> {
  const script = `Add-Type -AssemblyName System.Security; $in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${operation}($in, $null, 'CurrentUser'))`;
  // By its absolute path: a bare name would run a powershell.exe in the current directory first.
  const powershell = win32.join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );
  const result = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], input);
  if (result.code !== 0) {
    throw failed('Windows could not protect the Arbol CLI key', result);
  }
  return result.stdout.trim();
}

/** The key sealed by DPAPI for this Windows user, in ~/.arbol. */
function windows(path = join(homedir(), '.arbol', `${ACCOUNT}.dpapi`)): KeyStore {
  return {
    async read() {
      const sealed = await readFile(path, 'utf-8').catch(() => null);
      return sealed && Buffer.from(await dpapi('Unprotect', sealed.trim()), 'base64').toString('utf-8');
    },
    async create(hex) {
      const sealed = await dpapi('Protect', Buffer.from(hex).toString('base64'));
      await mkdir(join(path, '..'), { recursive: true, mode: 0o700 });
      await writeFile(path, `${sealed}\n`, { mode: 0o600, flag: 'wx' }).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code !== 'EEXIST') {
            throw error;
          }
        }
      );
    },
  };
}

export function systemKeyStore(platform = process.platform, keychain?: string): KeyStore {
  if (platform === 'darwin') {
    return macos(keychain);
  }
  if (platform === 'win32') {
    return windows();
  }
  return linux;
}

/** Whether any environment under `root` holds a sealed session. */
async function sealedSessions(root: string): Promise<boolean> {
  const environments = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const environment of environments) {
    if (environment.isDirectory()) {
      const files = await readdir(join(root, environment.name)).catch(() => []);
      if (files.some((name) => name.endsWith('.session'))) {
        return true;
      }
    }
  }
  return false;
}

/** One key creation at a time across processes. */
async function creating<T>(root: string, fn: () => Promise<T>): Promise<T> {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const path = join(root, 'session-key.lock');
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      const handle = await open(path, 'wx', 0o600);
      try {
        return await fn();
      } finally {
        await handle.close();
        await unlink(path).catch(() => undefined);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw error;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `Another arbol command is creating the session key; if none is running, remove ${path}`,
          {
            cause: error,
          }
        );
      }
      await sleep(100);
    }
  }
}

/**
 * The OS key, created on first use, once: under a lock, read back after creating, and never while
 * sealed sessions exist. A key missing then means the OS store lost it or could not answer, and
 * replacing it would make every saved session unreadable without revoking it.
 */
async function sessionKey(keys: KeyStore, root: string): Promise<Buffer> {
  let hex = await keys.read();
  if (!hex) {
    hex = await creating(root, async () => {
      const existing = await keys.read();
      if (existing) {
        return existing;
      }
      if (await sealedSessions(root)) {
        throw new Error(
          `The Arbol CLI key is missing from the OS credential store, but ${root} holds saved sessions. Unlock or restore the key, or remove those .session files and log in again.`
        );
      }
      await keys.create(randomBytes(32).toString('hex'));
      return keys.read();
    });
  }
  if (!hex || !KEY.test(hex)) {
    throw new Error('The Arbol CLI key in the OS credential store is invalid; remove it and log in again');
  }
  return Buffer.from(hex, 'hex');
}

/** Binds a sealed file to its name. */
const aad = (name: string) => Buffer.from(`arbol-cli-session\n${name}`);

interface Sealed {
  v: 1;
  iv: string;
  tag: string;
  data: string;
}

/**
 * A SecretStore of sealed files in one directory, named by their 64-hex key. Each is bound to its name,
 * so one profile's file cannot be passed off as another's. A file this key cannot open reads as absent:
 * the person logs in again.
 */
export function sealedStore(
  directory: string,
  keys: KeyStore = systemKeyStore(),
  // Every environment's sessions live under one root (~/.arbol), sealed with the same key.
  root = dirname(directory)
): SecretStore {
  let key: Promise<Buffer> | undefined;
  const unseal = () => {
    if (!key) {
      key = sessionKey(keys, root);
      // A failure, such as a locked keychain, is retried by the next call, not remembered.
      key.catch(() => {
        key = undefined;
      });
    }
    return key;
  };
  const path = (name: string) => {
    if (!NAME.test(name)) {
      throw new Error('Invalid credential key');
    }
    return join(directory, `${name}.session`);
  };
  return {
    async get(name) {
      const file = path(name);
      const secret = await unseal();
      let sealed: Sealed;
      try {
        sealed = JSON.parse(await readFile(file, 'utf-8'));
      } catch {
        return null;
      }
      try {
        const decipher = createDecipheriv('aes-256-gcm', secret, Buffer.from(sealed.iv, 'base64'), {
          authTagLength: 16,
        });
        decipher.setAAD(aad(name));
        decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
        return Buffer.concat([
          decipher.update(Buffer.from(sealed.data, 'base64')),
          decipher.final(),
        ]).toString('utf-8');
      } catch {
        return null;
      }
    },
    async set(name, value) {
      const secret = await unseal();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', secret, iv, { authTagLength: 16 });
      cipher.setAAD(aad(name));
      const data = Buffer.concat([cipher.update(value, 'utf-8'), cipher.final()]);
      const sealed: Sealed = {
        v: 1,
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        data: data.toString('base64'),
      };
      const target = path(name);
      const temporary = join(directory, `${name}-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, `${JSON.stringify(sealed)}\n`, { mode: 0o600, flag: 'wx' });
        await rename(temporary, target);
      } finally {
        await unlink(temporary).catch(() => undefined);
      }
    },
    async delete(name) {
      await unlink(path(name)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      });
    },
  };
}
