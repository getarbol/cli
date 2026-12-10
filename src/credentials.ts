import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink, open, lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { AuthConfig } from './config';
import { sealedStore } from './storage';
import type { KeyStore } from './storage';

/** One organization a person signed in to under a login profile. */
export interface Login {
  /** The signed grant reference shared by every organization in this approval. */
  organizationGrant?: string;
  key: string;
  subject: string;
  organizationId: string;
}
/** An organization signed in to on this machine: the CLI switches to it without the browser. */
export interface KnownLogin extends Login {
  /** Its name as Account shows it, or null when the login could not read it. */
  organizationName: string | null;
}
export interface Session {
  organizationGrant?: string;
  organizations?: { id: string; name: string }[];
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  subject: string;
  organizationId: string;
  refreshing?: boolean;
  /** When the renewal still marked `refreshing` was first sent. */
  refreshStartedAt?: number;
}

/**
 * Identity answers a renewal sent again within thirty seconds with the very same tokens, and issues
 * nothing new (REFRESH_TOKEN_REUSE_SECONDS in Arbol ID). The CLI counts on that answer only well inside
 * the window; after it, the same token is answered as a new renewal (src/oauth.ts).
 */
export const REFRESH_REPEAT_MS = 20_000;

/** Whether a renewal whose answer was lost is inside Identity's window, where it gets the same tokens. */
export function refreshCanRepeat(session: Session, now = Date.now()): boolean {
  return session.refreshStartedAt !== undefined && now - session.refreshStartedAt < REFRESH_REPEAT_MS;
}

/**
 * Whether only a new sign-in can use the session. One whose renewal's answer was lost still holds its
 * refresh token, which the next command sends again.
 */
export function sessionRequiresLogin(session: Session): boolean {
  return !session.refreshToken && session.expiresAt <= Date.now();
}

export interface SecretStore {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  delete: (key: string) => Promise<void>;
}

function isKnownLogin(value: unknown): value is KnownLogin {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === 'string' &&
    typeof entry.subject === 'string' &&
    typeof entry.organizationId === 'string' &&
    (entry.organizationGrant === undefined || typeof entry.organizationGrant === 'string') &&
    (entry.organizationName === null || typeof entry.organizationName === 'string')
  );
}

export function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** ~/.arbol, owned by the person and closed to everyone else, before anything is read from it. */
export async function privateDirectory(path: string, create = true): Promise<void> {
  if (create) {
    await mkdir(path, { recursive: true, mode: 0o700 });
  }
  const stat = await lstat(path);
  if (
    stat.isSymbolicLink() ||
    !stat.isDirectory() ||
    (process.platform !== 'win32' && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()))
  ) {
    throw new Error('Arbol credential directory must be owned by you with mode 0700');
  }
}

/** Where a login profile's sessions live: its name and everything that identifies the deployment. */
export function partition(profile: string, config: AuthConfig): string {
  return hash(JSON.stringify([profile, config.issuer, config.clientId, config.audience, config.api]));
}

export interface CredentialsOptions {
  /** The login profile these sessions belong to. */
  profile: string;
  /** ~/.arbol unless given, as tests do. */
  root?: string;
  /** A store of its own, as tests use; otherwise sessions are sealed under the OS key (`./storage`). */
  store?: SecretStore;
  /** The OS key's store, when sessions are sealed. */
  keys?: KeyStore;
}

/**
 * A login profile's sessions: one per organization signed in to, and the one commands use. Each is a
 * sealed file under ~/.arbol/<partition>/; the organizations and the one in use are plain metadata
 * beside them (names only, never tokens).
 */
export class Credentials {
  readonly config: AuthConfig;
  readonly profile: string;
  readonly store: SecretStore;
  readonly directory: string;
  constructor(config: AuthConfig, { profile, root = join(homedir(), '.arbol'), store, keys }: CredentialsOptions) {
    this.config = config;
    this.profile = profile;
    this.directory = join(root, partition(profile, config));
    this.store = store ?? sealedStore(this.directory, keys);
  }
  async initialize(): Promise<void> {
    await privateDirectory(this.directory);
  }
  async active({ createDirectory = true } = {}): Promise<Login> {
    await privateDirectory(this.directory, createDirectory);
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(join(this.directory, 'active.json'), 'utf-8'));
    } catch {
      throw new Error(`Profile ${this.profile} is signed out. Run arbol auth login --profile ${this.profile}`);
    }
    if (
      !raw ||
      typeof raw !== 'object' ||
      !('key' in raw) ||
      !('subject' in raw) ||
      !('organizationId' in raw) ||
      typeof raw.key !== 'string' ||
      typeof raw.subject !== 'string' ||
      typeof raw.organizationId !== 'string' ||
      ('organizationGrant' in raw && typeof raw.organizationGrant !== 'string') ||
      raw.key !==
        this.loginKey(
          raw.subject,
          'organizationGrant' in raw ? String(raw.organizationGrant) : raw.organizationId
        )
    ) {
      throw new Error('Invalid local login metadata');
    }
    return raw as Login;
  }
  /** Select a saved organization for one command while keeping the profile's active login. */
  async select(organizationId?: string): Promise<Login> {
    const active = await this.active();
    if (!organizationId || organizationId === active.organizationId) {
      return active;
    }
    const login = await this.savedOrganization(active, organizationId);
    if (!login) {
      throw new Error(
        `No saved login for ${organizationId} in profile ${this.profile}. Run arbol org use ${organizationId} --profile ${this.profile}`
      );
    }
    return login;
  }
  async savedOrganization(active: Login, organizationId: string): Promise<KnownLogin | undefined> {
    const known = await this.logins();
    const matches = known.filter(
      (entry) => entry.subject === active.subject && entry.organizationId === organizationId
    );
    return matches.find((entry) => entry.key === active.key) ?? matches.at(-1);
  }
  /** Every organization signed in to under this profile (names only; tokens stay in sealed sessions). */
  async logins(): Promise<KnownLogin[]> {
    await this.initialize();
    let raw: unknown = [];
    try {
      raw = JSON.parse(await readFile(join(this.directory, 'logins.json'), 'utf-8'));
    } catch {
      raw = [];
    }
    const known = (Array.isArray(raw) ? raw : []).filter(
      (entry): entry is KnownLogin =>
        isKnownLogin(entry) &&
        entry.key === this.loginKey(entry.subject, entry.organizationGrant ?? entry.organizationId)
    );
    const active = await this.active().catch(() => null);
    if (
      active &&
      !known.some((login) => login.key === active.key && login.organizationId === active.organizationId)
    ) {
      known.push({ ...active, organizationName: null });
    }
    return known;
  }
  /** Make a signed-in organization the one commands use. Its session must still be usable. */
  async use(login: Login): Promise<void> {
    const session = await this.session(login);
    if (sessionRequiresLogin(session)) {
      throw new Error('Saved session requires sign-in');
    }
    await this.#write('active.json', login);
  }
  /** Drop an organization from the logins, and stop using it if it was in use. */
  async forget(login: Login): Promise<void> {
    const logins = await this.logins();
    const remaining = logins.filter((known) => known.key !== login.key);
    await this.#write('logins.json', remaining);
    const active = await this.active().catch(() => null);
    if (active?.key === login.key) {
      await unlink(join(this.directory, 'active.json')).catch(() => undefined);
    }
  }
  /** The login a session belongs to. */
  loginOf(session: Pick<Session, 'subject' | 'organizationId' | 'organizationGrant'>): Login {
    return {
      key: this.loginKey(session.subject, session.organizationGrant ?? session.organizationId),
      organizationGrant: session.organizationGrant,
      subject: session.subject,
      organizationId: session.organizationId,
    };
  }
  loginKey(subject: string, organizationId: string): string {
    return hash(`${partition(this.profile, this.config)}\n${subject}\n${organizationId}`);
  }
  async session(login: Login): Promise<Session> {
    const raw = await this.store.get(login.key);
    if (!raw) {
      throw new Error(`No saved session. Run arbol auth login --profile ${this.profile}`);
    }
    const value = JSON.parse(raw);
    if (
      !value ||
      typeof value.accessToken !== 'string' ||
      !Number.isFinite(value.expiresAt) ||
      value.subject !== login.subject ||
      value.organizationGrant !== login.organizationGrant ||
      (!login.organizationGrant && value.organizationId !== login.organizationId) ||
      (login.organizationGrant &&
        !value.organizations?.some((org: { id: string }) => org.id === login.organizationId)) ||
      (value.refreshToken !== undefined && typeof value.refreshToken !== 'string')
    ) {
      throw new Error('Invalid saved session');
    }
    return value;
  }
  /** Save a new session, add its organization to the logins, and use it. */
  async save(session: Session, organizationName: string | null = null): Promise<void> {
    const login = this.loginOf(session);
    await this.initialize();
    await this.store.set(login.key, JSON.stringify(session));
    const logins = await this.logins();
    const others = logins.filter((known) => known.key !== login.key);
    const granted = session.organizations?.map((org) => ({
      ...login,
      organizationId: org.id,
      organizationName: org.name,
    })) ?? [{ ...login, organizationName }];
    await this.#write('logins.json', [...others, ...granted]);
    await this.#write('active.json', login);
  }
  /** Replace one metadata file atomically, readable only by its owner. */
  async #write(name: string, value: unknown): Promise<void> {
    const temporary = join(this.directory, `${name}-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, `${JSON.stringify(value)}\n`, { mode: 0o600, flag: 'wx' });
      await rename(temporary, join(this.directory, name));
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  }
  /** One rotating-refresh request per login, including concurrent CLI processes. */
  async locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
    await this.initialize();
    if (!/^[a-f0-9]{64}$/.test(key)) {
      throw new Error('Invalid credential key');
    }
    const path = join(this.directory, `${key}.lock`);
    const deadline = Date.now() + 30_000;
    let handle;
    while (!handle) {
      try {
        handle = await open(path, 'wx', 0o600);
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') {
          throw error;
        }
        // Never steal a lock: an interrupted rotating exchange needs explicit login/recovery.
        if (Date.now() >= deadline) {
          throw new Error(
            'Another auth operation holds the lock. If its process ended, remove the stale .lock file and log in again',
            { cause: error }
          );
        }
        await sleep(100);
      }
    }
    try {
      await handle.writeFile(String(process.pid));
      return await fn();
    } finally {
      await handle.close();
      await unlink(path);
    }
  }
}
