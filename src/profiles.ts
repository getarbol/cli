import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { origin, type AuthConfig } from './config';
import { privateDirectory } from './credentials';
import { CLIENT_ID, workosEndpoints } from './discovery';

/** Only deployment metadata is public. The signed sessions live in the sealed store. */
export interface Profile {
  kind: 'login';
  auth: AuthConfig;
}

interface ProfilesFile {
  formatVersion: 1;
  default: string | null;
  profiles: Record<string, Profile>;
}

/** Lowercase, as people type them: `default`, `work`, `staging`. */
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
  const auth = entry.auth as Record<string, unknown> | undefined;
  return (
    entry.kind === 'login' &&
    !!auth &&
    !!workosEndpoints(auth.issuer) &&
    typeof auth.clientId === 'string' &&
    CLIENT_ID.test(auth.clientId) &&
    typeof auth.api === 'string' &&
    origin(auth.api) === auth.api
  );
}

/** A separate registry keeps sign-in independent of any earlier credentials on this machine. */
export class Profiles {
  readonly root: string;
  constructor({ root = join(homedir(), '.arbol') }: { root?: string } = {}) {
    this.root = root;
  }
  async #read(): Promise<ProfilesFile> {
    await privateDirectory(this.root);
    let raw: string;
    try {
      raw = await readFile(join(this.root, 'workos.json'), 'utf-8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return { formatVersion: 1, default: null, profiles: {} };
    }
    const value = JSON.parse(raw) as Partial<ProfilesFile>;
    const profiles = value?.profiles;
    if (
      value?.formatVersion !== 1 ||
      !profiles || typeof profiles !== 'object' || Array.isArray(profiles) ||
      !Object.entries(profiles).every(([name, profile]) => PROFILE_NAME.test(name) && isProfile(profile))
    ) {
      throw new Error(`${join(this.root, 'workos.json')} is not an Arbol CLI configuration`);
    }
    const fallback = typeof value.default === 'string' && Object.hasOwn(profiles, value.default) ? value.default : null;
    return { formatVersion: 1, default: fallback, profiles };
  }
  /** Replace the file atomically, readable only by its owner. */
  async #write(file: ProfilesFile): Promise<void> {
    await privateDirectory(this.root);
    const temporary = join(this.root, `workos.json-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      await rename(temporary, join(this.root, 'workos.json'));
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
    const { profiles } = await this.#read();
    return Object.hasOwn(profiles, validProfileName(name)) ? profiles[name] : null;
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
    if (!Object.hasOwn(file.profiles, validProfileName(name))) {
      throw new Error(`There is no profile ${name}; arbol auth profiles lists yours`);
    }
    file.default = name;
    await this.#write(file);
  }
  /** Removing the default leaves it unset until a person chooses another profile. */
  async remove(name: string): Promise<void> {
    const file = await this.#read();
    delete file.profiles[validProfileName(name)];
    if (file.default === name) {
      file.default = null;
    }
    await this.#write(file);
  }
}
