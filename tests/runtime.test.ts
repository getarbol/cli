import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createClient } from '@arbol-ai/sdk';

import { commands } from '../src/generated/commands';
import { Profiles } from '../src/profiles';
import type { KeyStore } from '../src/storage';

const { main, suggestedName } = await import('../src/index');

type Command = (typeof commands)[keyof typeof commands];
const entries = Object.entries(commands) as [string, Command][];
const environment = { ...process.env };
const originalFetch = globalThis.fetch;
const temporary: string[] = [];

afterEach(async () => {
  process.env = { ...environment };
  globalThis.fetch = originalFetch;
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/** A machine of its own: the CLI's directory, and the OS key kept in memory instead of the keychain. */
async function machine() {
  const root = await mkdtemp(join(tmpdir(), 'arbol-cli-runtime-'));
  temporary.push(root);
  let hex: string | null = null;
  const keys: KeyStore = {
    read: async () => hex,
    create: async (value) => {
      hex ??= value;
    },
  };
  return { root, keys, profiles: new Profiles({ root, keys }) };
}

/** Run the CLI on a machine (a fresh one unless given) with no credential, returning what it printed. */
async function run(argv: string[], on?: Awaited<ReturnType<typeof machine>>): Promise<string> {
  const { root, keys } = on ?? (await machine());
  delete process.env.ARBOL_API_KEY;
  delete process.env.ARBOL_PROFILE;
  delete process.env.ARBOL_API_URL;
  let out = '';
  const write = spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    out += String(chunk);
    return true;
  });
  try {
    await main(argv, { root, keys });
  } finally {
    write.mockRestore();
  }
  return out;
}

/** An API key profile, as arbol auth api-key saves one. */
async function keyProfile(on: Awaited<ReturnType<typeof machine>>, name: string, api = 'https://api.getarbol.com') {
  const key = `arb_live_${'a'.repeat(20)}_${'b'.repeat(40)}`;
  await on.profiles.saveApiKey(name, key);
  await on.profiles.save(name, {
    kind: 'api-key',
    api,
    keyId: 'a'.repeat(20),
    organizationId: 'org_A1b2C3d4',
    organizationName: 'Clinic',
  });
  return key;
}

test('retirement refuses a mismatched selection and requires a human profile', async () => {
  const on = await machine();
  await keyProfile(on, 'ci');
  const input = ['meristemo','organizations','retire','org_Fixture','--slug','fixture','--reason','Fixture cleanup','--yes'];
  await expect(run([...input, '--organization','org_Other'], on)).rejects.toThrow('must match');
  await expect(run([...input, '--profile','ci'], on)).rejects.toThrow('requires a user signed in through Arbol ID');
});

describe('commands Forge generated', () => {
  test('every command runs through the @arbol-ai/sdk method of its operation', () => {
    const client = createClient({ baseUrl: 'https://api.getarbol.com', token: 'unused' });
    for (const [, command] of entries) {
      const method = command.sdkPath.reduce<unknown>(
        (node, key) => (node as Record<string, unknown> | undefined)?.[key],
        client
      );
      expect(typeof method, command.operation).toBe('function');
    }
  });

  test('a hyphenated namespace resolves its SDK method without sending a request', async () => {
    const printed = JSON.parse(await run(['nueva-eps', 'connections', 'list', '--dry-run']));
    expect(printed.operation).toBe('nueva-eps.connections.list');
    expect(printed.method).toBe('GET');
    expect(new URL(printed.url).pathname).toBe('/v1/nueva-eps/connections');
  });

  test('a service is one word, and its published id still runs the same command', async () => {
    const [name, command] =
      entries.find(
        ([, candidate]) =>
          candidate.operation.split('.')[0]?.includes('-') &&
          candidate.effect === 'read' &&
          !candidate.pathField &&
          candidate.fields.every((field) => !field.required)
      ) ?? [];
    if (!name || !command) {
      throw new Error('The release has no read command of a hyphenated service without required fields');
    }
    const [word, ...rest] = name.split(' ');
    const id = command.operation.split('.')[0] ?? '';
    expect(word).toBe(id.replaceAll('-', ''));
    for (const typed of [word, id]) {
      const printed = JSON.parse(await run([typed, ...rest, '--dry-run']));
      expect(printed.operation).toBe(command.operation);
      expect(new URL(printed.url).pathname.startsWith(`/v1/${id}/`)).toBe(true);
    }
    expect(await run([id])).toContain(`arbol ${name}`);
    expect(await run([id])).toBe(await run([word ?? '']));
  });

  test('no command spells a service with a hyphen, and help lists each service once', async () => {
    const services = new Set(entries.map(([name]) => name.split(' ')[0] ?? ''));
    for (const service of services) {
      expect(service).not.toContain('-');
    }
    const help = await run(['--help']);
    const listed = help.split('\nServices\n')[1]?.split('\n')[0]?.trim().split(', ') ?? [];
    expect(listed).toEqual([...services].toSorted());
  });

  test('every deletion must be confirmed, and every command names its effect', () => {
    for (const [, command] of entries) {
      expect(['read', 'write', 'delete']).toContain(command.effect);
      if (command.effect === 'delete') {
        expect(command.confirmation).toBeTruthy();
      }
    }
  });

  test('--dry-run prints the request and reads no credential', async () => {
    const [name, command] =
      entries.find(([, candidate]) => candidate.effect === 'read' && !candidate.pathField) ?? [];
    if (!name || !command) {
      throw new Error('The release has no read command without an id');
    }
    const printed = JSON.parse(await run([...name.split(' '), '--dry-run']));
    expect(printed.operation).toBe(command.operation);
    expect(printed.url.startsWith('https://api.getarbol.com/v1/')).toBe(true);
    expect(printed.organization).toEqual({ id: null, source: 'unavailable' });
  });

  test('a deletion off a terminal needs --yes, and nothing is sent without it', async () => {
    const [name, command] =
      entries.find(([, candidate]) => candidate.confirmation && candidate.pathField) ?? [];
    if (!name || !command) {
      throw new Error('The release has no deletion by id');
    }
    const required = command.fields.flatMap((field) => (field.required ? [`--${field.flag}`, 'x'] : []));
    // As in a script or CI, even when the tests run in a terminal.
    const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
    try {
      await expect(run([...name.split(' '), 'id_1', ...required])).rejects.toThrow('--yes');
    } finally {
      if (tty) {
        Object.defineProperty(process.stdin, 'isTTY', tty);
      } else {
        delete (process.stdin as { isTTY?: boolean }).isTTY;
      }
    }
  });

  test('auth commands refuse --dry-run and --yes instead of acting anyway', async () => {
    await expect(run(['auth', 'logout', '--dry-run'])).rejects.toThrow('apply to operations, not to auth');
    await expect(run(['auth', 'switch', '--yes'])).rejects.toThrow('apply to operations, not to auth');
  });

  test('help wins over execution and validation, including for auth commands', async () => {
    const on = await machine();
    await keyProfile(on, 'ci');
    const output = await run(['auth', 'logout', '--help', '--profile', 'ci', '--unused'], on);
    expect(output).toContain('arbol auth logout');
    expect(await on.profiles.get('ci')).not.toBeNull();
    expect(await run(['auth', 'login', '--help', '--profile', 'missing'], on)).toContain('arbol auth login');
  });

  test('a purchase and a key rotation both require consent before credentials are loaded', async () => {
    const purchase = ['account', 'wallet-top-ups', 'create', '--credits', '25', '--json'];
    const rotation = ['account', 'api-keys', 'rotate', 'key_example', '--json'];
    await expect(run(purchase)).rejects.toMatchObject({
      reason: 'confirmation_required',
      details: { data: { effects: { amount: 25, currency: 'USD' } } },
    });
    await expect(run(rotation)).rejects.toMatchObject({
      reason: 'confirmation_required',
      details: { data: { effects: { apiKeyId: 'key_example' } } },
    });
    await expect(run([...purchase, '--yes'])).rejects.toMatchObject({ reason: 'missing_scope' });
  });

  test('JSON help and search use canonical commands and exclude hidden staff operations', async () => {
    const path = ['raiz', 'agents', 'list'];
    const help = JSON.parse(await run([...path, '--help', '--json']));
    expect(help.path).toEqual(path);
    expect(help.resultSchema.$ref).toContain('#/components/schemas/');
    const result = JSON.parse(await run(['help', 'search', 'list agents', '--json']));
    expect(result.commands).toContainEqual({ path, summary: 'List Agents' });
    expect(result.commands.length).toBeLessThanOrEqual(10);
    const hidden = JSON.parse(await run(['help', 'search', 'grant arbol ai superadministrator access', '--json']));
    expect(hidden.commands).toEqual([]);
  });

  test('JSON operation previews and profile logout return a result document', async () => {
    const preview = JSON.parse(await run(['raiz', 'agents', 'list', '--dry-run', '--json']));
    expect(preview.operation).toBe('raiz.agents.list');
    const on = await machine();
    await keyProfile(on, 'ci');
    const result = JSON.parse(await run(['auth', 'logout', '--profile', 'ci', '--json'], on));
    expect(result).toEqual({ profile: 'ci', outcome: 'forgotten', remoteRevocation: 'not_requested' });
    expect(await on.profiles.get('ci')).toBeNull();
  });

  test('a command lists its flags, their values and an example', async () => {
    const [name, command] =
      entries.find(([, candidate]) => candidate.fields.some((field) => 'choices' in field)) ?? [];
    if (!name || !command) {
      throw new Error('The release has no flag with a closed list of values');
    }
    const help = await run([...name.split(' '), '--help']);
    expect(help).toContain('Usage');
    expect(help).toContain('one of ');
    expect(help).toContain('Example');
  });
});

describe('profiles', () => {
  test('with none, a command says how to sign in, and the listing is empty', async () => {
    const on = await machine();
    expect(JSON.parse(await run(['auth', 'profiles', '--json'], on))).toEqual([]);
    await expect(run(['visoft', 'connections', 'list'], on)).rejects.toThrow('arbol auth login');
    await expect(run(['auth', 'use', 'work'], on)).rejects.toThrow('There is no profile work');
  });

  test('a command sends the profile\'s API key, sealed until it is used', async () => {
    const on = await machine();
    const key = await keyProfile(on, 'ci');
    const sent: Request[] = [];
    globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
      sent.push(new Request(String(input instanceof Request ? input.url : input), init));
      return Response.json({
        success: true,
        data: { object: 'list', data: [], pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null } },
        error: null,
        metadata: { requestId: 'request_1' },
      });
    }) as typeof fetch;
    const printed = JSON.parse(await run(['visoft', 'connections', 'list'], on));
    expect(printed.object).toBe('list');
    expect(sent.map((request) => [request.url.split('?')[0], request.headers.get('authorization')])).toEqual([
      ['https://api.getarbol.com/v1/visoft/connections', `Bearer ${key}`],
    ]);
  });

  test('--profile and ARBOL_PROFILE choose a profile; an API key given to the command wins over all', async () => {
    const on = await machine();
    await keyProfile(on, 'ci');
    await keyProfile(on, 'staging', 'https://staging.example.com');
    const url = async (argv: string[]) => JSON.parse(await run([...argv, '--dry-run'], on)).url as string;
    expect(await url(['visoft', 'connections', 'list'])).toStartWith('https://api.getarbol.com/');
    expect(await url(['visoft', 'connections', 'list', '--profile', 'staging'])).toStartWith('https://staging.example.com/');
    await run(['auth', 'use', 'staging'], on);
    expect(JSON.parse(await run(['auth', 'profiles', '--json'], on)).find((row: { default: boolean }) => row.default).name).toBe(
      'staging'
    );
    process.env.ARBOL_API_KEY = `arb_live_${'c'.repeat(20)}_${'d'.repeat(40)}`;
    await expect(main(['visoft', 'connections', 'list', '--profile', 'ci'], on)).rejects.toThrow('both name a credential');
  });

  test('status names the key without revealing it; logout forgets the profile and its key', async () => {
    const on = await machine();
    const key = await keyProfile(on, 'ci');
    const status = await run(['auth', 'status', '--json'], on);
    expect(JSON.parse(status)).toMatchObject({ credential: 'api-key', profile: 'ci', keyId: 'a'.repeat(20) });
    expect(status).not.toContain(key);
    await run(['auth', 'logout'], on);
    expect(JSON.parse(await run(['auth', 'profiles', '--json'], on))).toEqual([]);
  });

  test('auth status --check verifies the API key against its organization', async () => {
    const on = await machine();
    const key = await keyProfile(on, 'ci');
    globalThis.fetch = (async (input, init) => {
      const request = new Request(String(input instanceof Request ? input.url : input), init);
      expect(request.headers.get('authorization')).toBe(`Bearer ${key}`);
      expect(new URL(request.url).pathname).toBe('/v1/account/organization');
      return Response.json({
        success: true,
        data: { id: 'org_A1b2C3d4', name: 'Clinic' },
        error: null,
        metadata: { requestId: 'request_1' },
      });
    }) as typeof fetch;
    const status = await run(['auth', 'status', '--check', '--json'], on);
    expect(JSON.parse(status)).toMatchObject({ organizationId: 'org_A1b2C3d4', verified: true });
    expect(status).not.toContain(key);
  });
});

describe('login into another account or organization', () => {
  test('suggests a profile name from the organization, unused', () => {
    expect(suggestedName('Somos Salud IPS', [])).toBe('somos-salud-ips');
    expect(suggestedName('Clínica Ñandú & Co.', [])).toBe('clinica-nandu-co');
    expect(suggestedName('Somos Salud IPS', ['somos-salud-ips', 'somos-salud-ips-2'])).toBe('somos-salud-ips-3');
    expect(suggestedName(null, ['profile'])).toBe('profile-2');
    expect(suggestedName('A'.repeat(60), []).length).toBeLessThanOrEqual(32);
  });

  test('--version names the CLI and the API release its commands were generated from', async () => {
    const generation = (await import('../src/generated/generation.json')).default as { release: string };
    expect(await run(['--version'])).toBe(`arbol dev (Arbol API ${generation.release})\n`);
  });
});
