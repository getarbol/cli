import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { AuthConfig } from './config';
import { hash, privateDirectory } from './credentials';
import type { SecretStore } from './credentials';
import { sealedStore } from './storage';
import type { KeyStore } from './storage';

/**
 * A named way to call Arbol: a person's login (its sessions in `./credentials`), or an API key, which
 * is sealed like a session and never written in the clear.
 */
export type Profile =
  | { kind: 'login'; auth: AuthConfig }
  | {
      kind: 'api-key';
      api: string;
      /** The key's client id, which names it without revealing it. */
      keyId: string;
      organizationId: string | null;
      organizationName: string | null;
    };

interface ProfilesFile {
  formatVersion: 1;
  default: string | null;
  profiles: Record<string, Profile>;
}

/** Lowercase, as people type them: `default`, `work`, `ci`, `staging-bot`. */
export const PROFILE_NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export function validProfileName(name: string): string {
  if (!PROFILE_NAME.test(name)) {
    throw new Error(`"${name}" is not a profile name: use lowercase letters, digits, - and _ (up to 32)`);
  }
  return name;
}

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as Record<string, unknown>;
  if (entry.kind === 'login') {
    const auth = entry.auth as Record<string, unknown> | undefined;
    return (
      !!auth &&
      ['issuer', 'clientId', 'audience', 'api', 'scopes', 'redirectUri'].every(
        (field) => typeof auth[field] === 'string'
      )
    );
  }
  return (
    entry.kind === 'api-key' &&
    typeof entry.api === 'string' &&
    typeof entry.keyId === 'string' &&
    (entry.organizationId === null || typeof entry.organizationId === 'string') &&
    (entry.organizationName === null || typeof entry.organizationName === 'string')
  );
}

/**
 * The profiles in ~/.arbol/config.json and the one commands use by default. The file holds no
 * secret: an API key is sealed in ~/.arbol/keys/, under the same OS key as the sessions.
 */
export class Profiles {
  readonly root: string;
  readonly keys: SecretStore;
  constructor({ root = join(homedir(), '.arbol'), store, keys }: { root?: string; store?: SecretStore; keys?: KeyStore } = {}) {
    this.root = root;
    this.keys = store ?? sealedStore(join(root, 'keys'), keys, root);
  }
  async #read(): Promise<ProfilesFile> {
    await privateDirectory(this.root);
    let raw: string;
    try {
      raw = await readFile(join(this.root, 'config.json'), 'utf-8');
    } catch {
      return { formatVersion: 1, default: null, profiles: {} };
    }
    const value = JSON.parse(raw) as Partial<ProfilesFile>;
    const profiles = value.profiles && typeof value.profiles === 'object' ? value.profiles : {};
    if (
      value.formatVersion !== 1 ||
      !Object.entries(profiles).every(([name, profile]) => PROFILE_NAME.test(name) && isProfile(profile))
    ) {
      throw new Error(`${join(this.root, 'config.json')} is not an Arbol CLI configuration`);
    }
    const fallback = typeof value.default === 'string' && value.default in profiles ? value.default : null;
    return { formatVersion: 1, default: fallback, profiles };
  }
  /** Replace the file atomically, readable only by its owner. */
  async #write(file: ProfilesFile): Promise<void> {
    await privateDirectory(this.root);
    const temporary = join(this.root, `config.json-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      await rename(temporary, join(this.root, 'config.json'));
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  }
  async list(): Promise<{ name: string; profile: Profile; isDefault: boolean }[]> {
    const file = await this.#read();
    return Object.entries(file.profiles)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([name, profile]) => ({ name, profile, isDefault: name === file.default }));
  }
  async defaultName(): Promise<string | null> {
    return (await this.#read()).default;
  }
  async get(name: string): Promise<Profile | null> {
    return (await this.#read()).profiles[validProfileName(name)] ?? null;
  }
  /** Save a profile; the first one saved becomes the default. */
  async save(name: string, profile: Profile): Promise<void> {
    const file = await this.#read();
    file.profiles[validProfileName(name)] = profile;
    file.default ??= name;
    await this.#write(file);
  }
  async setDefault(name: string): Promise<void> {
    const file = await this.#read();
    if (!(validProfileName(name) in file.profiles)) {
      throw new Error(`There is no profile ${name}; arbol auth profiles lists yours`);
    }
    file.default = name;
    await this.#write(file);
  }
  /** Forget a profile and, for an API key, the sealed key. The default is then unset if it was this one. */
  async remove(name: string): Promise<void> {
    const file = await this.#read();
    const profile = file.profiles[validProfileName(name)];
    if (!profile) {
      return;
    }
    if (profile.kind === 'api-key') {
      await this.keys.delete(this.#keyName(name));
    }
    delete file.profiles[name];
    if (file.default === name) {
      file.default = null;
    }
    await this.#write(file);
  }
  async saveApiKey(name: string, key: string): Promise<void> {
    await privateDirectory(join(this.root, 'keys'));
    await this.keys.set(this.#keyName(validProfileName(name)), key);
  }
  async apiKey(name: string): Promise<string> {
    const key = await this.keys.get(this.#keyName(validProfileName(name)));
    if (!key) {
      throw new Error(`Profile ${name} has no saved API key. Save it again with arbol auth api-key --profile ${name}`);
    }
    return key;
  }
  #keyName(name: string): string {
    return hash(`api-key\n${name}`);
  }
}
