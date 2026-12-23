import { beforeEach, afterEach, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createClient } from '@arbol-ai/sdk';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

import { commands } from '../src/generated/commands';
import { Profiles } from '../src/profiles';
import type { KeyStore } from '../src/storage';

const { main, suggestedName } = await import('../src/index');

type Command = (typeof commands)[keyof typeof commands];
const entries = Object.entries(commands) as [string, Command][];
const environment = { ...process.env };
const originalFetch = globalThis.fetch;
const temporary: string[] = [];

beforeEach(() => {
  delete process.env.ARBOL_WORKOS_API_KEY;
  delete process.env.ARBOL_PROFILE;
  delete process.env.ARBOL_API_URL;
  delete process.env.ARBOL_SIGN_IN_URL;
  globalThis.fetch = Object.assign(async () => {
    throw new Error('Unexpected network access');
  }, { preconnect: originalFetch.preconnect });
});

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
  return { root, keys, profiles: new Profiles({ root }) };
}

/** Run the CLI on a machine (a fresh one unless given) with no credential, returning what it printed. */
async function run(argv: string[], on?: Awaited<ReturnType<typeof machine>>): Promise<string> {
  const { root, keys } = on ?? (await machine());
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

const UVA = 'https://uva.getarbol.com';
const auth = {
  issuer: 'https://api.workos.com/user_management/client_env',
  clientId: 'client_cli',
  api: 'https://uva.getarbol.com',
};

test('every namespace Uva publishes is reachable, by its operation ids', async () => {
  expect([...new Set(entries.map(([, command]) => command.operation.split('.')[0]))].sort()).toEqual([
    'agenda', 'amate', 'integrations', 'manglar', 'raiz',
  ]);
  for (const [name, command] of entries) {
    expect(name).toBe(command.operation.split('.').map((part) => part.replaceAll(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)).join(' '));
  }
  const catalog = JSON.parse(await run(['help', '--all', '--json']));
  const names = catalog.commands.map((entry: { path: string[] }) => entry.path.join(' '));
  expect(names).toContain('integrations sanitas lookup-affiliation');
  expect(names).toContain('integrations visoft get-service-catalog');
  expect(names).not.toContain('auth api-key');
  expect(JSON.stringify(catalog)).toContain('--api-key-stdin');
  for (const command of [
    'integrations sanitas affiliations lookup', 'raiz agents list', 'sanitas lookup-affiliation', 'account organization get', 'account connections list', 'connections tools list con_fixture',
    'meristemo organizations retire org_fixture', 'staff organizations retire org_fixture',
  ]) {
    await expect(run([...command.split(' '), '--dry-run'])).rejects.toThrow('Unknown command');
  }
  await expect(run(['auth', 'api-key'])).rejects.toThrow('Unknown auth command');
  await expect(run(['raiz', 'list-agents', '--api-key-stdin', '--input', '-'])).rejects.toThrow('Use --input');
  process.env.ARBOL_API_KEY = 'synthetic';
  process.env.ARBOL_M2M_CLIENT_ID = 'synthetic';
  process.env.ARBOL_M2M_CLIENT_SECRET = 'synthetic';
  await expect(run(['raiz', 'list-agents'])).rejects.toMatchObject({ reason: 'login_required' });
});

test('uses a WorkOS key without OAuth, output disclosure or a tenant override', async () => {
  const key = 'workos_synthetic_key';
  process.env.ARBOL_WORKOS_API_KEY = key;
  const command = ['integrations','oficlinic','list-payers','--json'];
  let calls = 0;
  globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
    calls++;
    const request = input instanceof Request ? input : new Request(String(input), init);
    expect(request.url).toBe(`${UVA}/v1/integrations/oficlinic/payers`);
    expect(request.headers.get('authorization')).toBe(`Bearer ${key}`);
    return Response.json({success:true,data:{id:'demo'},error:null,metadata:{requestId:'demo'}});
  }, { preconnect: originalFetch.preconnect });
  await expect(run([...command,'--organization','org_other'])).rejects.toThrow('organization');
  await expect(run([...command,'--profile','other'])).rejects.toThrow('profile');
  await expect(run([...command,'--api-key-stdin'])).rejects.toThrow('one WorkOS');
  const preview = await run([...command,'--dry-run']);
  expect(preview).not.toContain(key);
  expect(JSON.parse(preview).organization.source).toBe('workos-api-key');
  expect(JSON.parse(await run(command))).toEqual({id:'demo'});
  process.env.ARBOL_WORKOS_API_KEY = 'arb_live_synthetic';
  await expect(run(command)).rejects.toMatchObject({reason:'invalid_api_key'});
  expect(calls).toBe(1);
});

test('previews the current Visoft cancellation without an undeclared idempotency header', async () => {
  const preview = JSON.parse(await run([
    'integrations', 'visoft', 'cancel-appointment', '--document-number', 'DEMO01',
    '--reference', 'synthetic', '--dry-run', '--json',
  ]));
  expect(preview.operation).toBe('integrations.visoft.cancelAppointment');
  expect(preview.headers?.['Idempotency-Key']).toBeUndefined();
  expect(preview.body).toEqual({ documentNumber: 'DEMO01', reference: 'synthetic' });
});

describe('commands Forge generated', () => {
  test('every command runs through the @arbol-ai/sdk method of its operation', () => {
    const client = createClient({ baseUrl: UVA, token: 'unused' });
    for (const [, command] of entries) {
      const method = command.sdkPath.reduce<unknown>(
        (node, key) => (node as Record<string, unknown> | undefined)?.[key],
        client
      );
      expect(typeof method, command.operation).toBe('function');
    }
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

  test('a lookup is a read, and nothing named after a change is', () => {
    const effects = new Map<string, string>(entries.map(([, command]) => [command.operation, command.effect]));
    for (const operation of [
      'agenda.searchAppointments', 'agenda.listAgentPatientAppointments', 'integrations.famisanar.lookupAffiliation',
      'integrations.sura.prepareAppointment', 'manglar.findPatientByDocument', 'manglar.runSql',
    ]) {
      expect(effects.get(operation), operation).toBe('read');
    }
    const changes = /\.(?:add|book|cancel|correct|create|delete|import|merge|publish|record|reschedule|save|send|start|submit|update|upload|verify)[A-Z]/;
    for (const [operation, effect] of effects) {
      if (changes.test(operation)) expect(effect, operation).not.toBe('read');
    }
  });

  test('--dry-run prints the request and reads no credential', async () => {
    const [name, command] =
      entries.find(([, candidate]) => candidate.effect === 'read' && !candidate.pathField
        && !('required' in candidate.inputSchema && candidate.inputSchema.required.length)) ?? [];
    if (!name || !command) {
      throw new Error('The release has no read command without an id');
    }
    const printed = JSON.parse(await run([...name.split(' '), '--dry-run']));
    expect(printed.operation).toBe(command.operation);
    expect(printed.url.startsWith(`${UVA}/v1/`)).toBe(true);
    expect(printed.organization).toEqual({ id: null, source: 'unavailable' });
  });

  test('a deletion off a terminal needs --yes, and nothing is sent without it', async () => {
    const args = ['raiz', 'delete-agent', 'agt_01m45h8q2rf3t9w6y7z0b1c2d3'];
    await expect(run([...args, '--json'])).rejects.toMatchObject({ reason: 'confirmation_required' });
    await expect(run([...args, '--non-interactive'])).rejects.toThrow('--yes');
  });

  test('auth commands refuse --dry-run and --yes instead of acting anyway', async () => {
    await expect(run(['auth', 'logout', '--dry-run'])).rejects.toThrow('apply to operations, not to auth');
    await expect(run(['auth', 'switch', '--yes'])).rejects.toThrow('apply to operations, not to auth');
  });

  test('help wins over execution and validation, including for auth commands', async () => {
    const on = await machine();
    await on.profiles.save('work', { kind: 'login', auth });
    const output = await run(['auth', 'logout', '--help', '--profile', 'work', '--unused'], on);
    expect(output).toContain('arbol auth logout');
    expect(await on.profiles.get('work')).not.toBeNull();
    expect(await run(['auth', 'login', '--help', '--profile', 'missing'], on)).toContain('arbol auth login');
  });

  test('JSON help and search use canonical commands and exclude hidden staff operations', async () => {
    const path = ['raiz', 'list-agents'];
    const help = JSON.parse(await run([...path, '--help', '--json']));
    expect(help.path).toEqual(path);
    expect(help.resultSchema.$ref).toContain('#/components/schemas/');
    const result = JSON.parse(await run(['help', 'search', 'list agents', '--json']));
    expect(result.commands).toContainEqual({ path, summary: 'List Agents' });
    expect(result.commands.length).toBeLessThanOrEqual(10);
    const hidden = JSON.parse(await run(['help', 'search', 'grant arbol ai superadministrator access', '--json']));
    expect(hidden.commands).toEqual([]);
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
    await expect(run(['raiz', 'list-agents'], on)).rejects.toThrow('arbol auth login');
    await expect(run(['auth', 'use', 'work'], on)).rejects.toThrow('There is no profile work');
  });

  test('an explicit profile takes precedence over the environment and the default', async () => {
    const on = await machine();
    await on.profiles.save('work', { kind: 'login', auth });
    const signIn = 'https://staging.example.com';
    await on.profiles.save('staging', { kind: 'login', auth: { ...auth, api: signIn } });
    const rows = async () =>
      Object.fromEntries((JSON.parse(await run(['auth', 'profiles', '--json'], on)) as { name: string; default: boolean }[])
        .map((row) => [row.name, row.default]));
    expect(await rows()).toEqual({ staging: false, work: true });
    await run(['auth', 'use', 'staging', '--json'], on);
    expect(await rows()).toEqual({ staging: true, work: false });
  });

  test('commands go to Uva, or to ARBOL_API_URL, whichever profile signed in', async () => {
    const on = await machine();
    await on.profiles.save('work', { kind: 'login', auth });
    await on.profiles.save('staging', { kind: 'login', auth: { ...auth, api: 'https://staging.example.com' } });
    const url = async (...args: string[]) =>
      JSON.parse(await run(['raiz', 'list-agents', '--dry-run', ...args], on)).url as string;
    expect(await url()).toBe(`${UVA}/v1/raiz/agents`);
    expect(await url('--profile', 'staging')).toBe(`${UVA}/v1/raiz/agents`);
    process.env.ARBOL_API_URL = 'https://uva.staging.example.com';
    expect(await url()).toBe('https://uva.staging.example.com/v1/raiz/agents');
  });

  test('a problem prints its code, title and request, never its detail', async () => {
    const on = await machine();
    process.env.ARBOL_WORKOS_API_KEY = 'workos_synthetic_key';
    globalThis.fetch = Object.assign(async () => new Response(JSON.stringify({
      type: 'https://docs.getarbol.com/problems/maximus/unauthorized', status: 401,
      title: 'A valid access token is required.', code: 'UNAUTHORIZED', detail: 'private detail',
    }), { status: 401, headers: { 'content-type': 'application/problem+json', 'x-request-id': 'req_fixture' } }),
    { preconnect: originalFetch.preconnect });
    const { describeFailure, describeMachineFailure } = await import('../src/index');
    const failure = await run(['integrations', 'adres', 'lookup-affiliation', '--document-type', 'CC',
      '--document-number', '1', '--json'], on).catch((error: unknown) => error);
    expect(describeFailure(failure)).toBe('UNAUTHORIZED: A valid access token is required. [request req_fixture]');
    expect(describeMachineFailure(failure)).toEqual({
      status: 'error', reason: 'unauthorized', code: 'UNAUTHORIZED', message: 'A valid access token is required.',
      httpStatus: 401, type: 'https://docs.getarbol.com/problems/maximus/unauthorized', requestId: 'req_fixture',
    });
    expect(JSON.stringify(describeMachineFailure(failure))).not.toContain('private detail');
  });

  test('a lookup that fails says why and that it can be repeated; a change says to check first', async () => {
    const on = await machine();
    process.env.ARBOL_WORKOS_API_KEY = 'workos_synthetic_key';
    const answer = (status: number, code: string) => {
      globalThis.fetch = Object.assign(async () => new Response(JSON.stringify({
        type: 'https://docs.getarbol.com/problems/famisanar/fixture', status, title: 'The provider did not answer.', code,
      }), { status, headers: { 'content-type': 'application/problem+json', 'x-request-id': 'req_fixture', 'retry-after': '30' } }),
      { preconnect: originalFetch.preconnect });
    };
    const { describeFailure, describeMachineFailure } = await import('../src/index');
    const failureOf = (...argv: string[]) => run([...argv, '--json'], on).catch((error: unknown) => error);
    const lookup = ['integrations', 'famisanar', 'lookup-affiliation', '--document-number', '1'];
    const changes = [['raiz', 'cancel-task', 'job_01m45h8q2rf3t9w6y7z0b1c2d3'], ['raiz', 'delete-agent', 'agt_01m45h8q2rf3t9w6y7z0b1c2d3', '--yes']];

    answer(503, 'PROVIDER_UNAVAILABLE');
    const failed = await failureOf(...lookup);
    expect(describeFailure(failed)).toBe(
      'PROVIDER_UNAVAILABLE: The provider did not answer. Try again in 30 s. [request req_fixture]'
    );
    expect(describeMachineFailure(failed)).toEqual({
      status: 'error', reason: 'provider_unavailable', code: 'PROVIDER_UNAVAILABLE', message: 'The provider did not answer.',
      httpStatus: 503, type: 'https://docs.getarbol.com/problems/famisanar/fixture', requestId: 'req_fixture',
      retryable: true, retryAfterSeconds: 30,
    });
    for (const change of changes) {
      expect(describeMachineFailure(await failureOf(...change)), change[1]).toMatchObject({
        reason: 'unknown_outcome', requestId: 'req_fixture', retryable: false,
      });
    }

    // Refused before it ran: the wait is all there is to say.
    answer(429, 'RATE_LIMITED');
    for (const argv of [lookup, ...changes]) {
      const refused = describeMachineFailure(await failureOf(...argv));
      expect(refused, argv[1]).toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 30 });
      expect(refused, argv[1]).not.toHaveProperty('retryable');
    }
  });

  test('suggests a unique profile name from the WorkOS organization', () => {
    expect(suggestedName('org_ONE', ['org-one'])).toBe('org-one-2');
    expect(suggestedName('org_' + 'A'.repeat(60), []).length).toBeLessThanOrEqual(32);
  });

  test('--version names the CLI and the API release its commands were generated from', async () => {
    const generation = (await import('../src/generated/generation.json')).default as { release: string };
    expect(await run(['--version'])).toBe(`arbol dev (Arbol API ${generation.release})\n`);
  });
});

test('a person approves each organization in WorkOS and sends its signed session to Uva', async () => {
  const on = await machine();
  const pair = await generateKeyPair('RS256');
  const key = { ...await exportJWK(pair.publicKey), kid: 'fixture', alg: 'RS256', use: 'sig' };
  const issued = new Map<string, string>();
  const calls: Request[] = [];
  const ended: string[] = [];
  let organization = 'org_First';
  let checks = 0;
  const device = 'urn:ietf:params:oauth:grant-type:device_code';
  globalThis.fetch = Object.assign(async (input: Request | URL | string, init?: RequestInit) => {
    const request = new Request(String(input), init);
    const url = new URL(request.url);
    if (url.origin === UVA && url.pathname.startsWith('/v1/')) {
      calls.push(request);
      return Response.json({
        object: 'list', data: [], pageInfo: { hasNextPage: false },
      });
    }
    expect(request.headers.has('authorization')).toBe(false);
    if (url.href === `${UVA}/.well-known/oauth-client/arbol-cli`) {
      return Response.json({
        client_id: auth.clientId, issuer: auth.issuer, application_type: 'native',
        token_endpoint_auth_method: 'none', grant_types: [device, 'refresh_token'],
      });
    }
    expect(url.origin).toBe('https://api.workos.com');
    if (url.pathname === '/user_management/authorize/device') {
      return Response.json({
        user_code: 'CODE-1234', device_code: 'private-fixture',
        verification_uri: 'https://fixture.authkit.app/device', expires_in: 30, interval: 0.01,
      });
    }
    if (url.pathname === '/sso/jwks/client_env') return Response.json({ keys: [key] });
    if (url.pathname === '/user_management/sessions/logout') {
      expect(request.redirect).toBe('manual');
      ended.push(url.searchParams.get('session_id') ?? '');
      return new Response(null, { status: 302 });
    }
    if (url.pathname !== '/user_management/authenticate') throw new Error('Unexpected fixture request');
    const form = new URLSearchParams(await request.text());
    if (form.get('grant_type') === 'refresh_token') {
      checks++;
      expect(form.get('refresh_token')).toBe(`refresh-${organization}`);
      expect(form.get('organization_id')).toBe(organization === 'org_Wrong' ? 'org_Second' : organization);
    }
    const access = await new SignJWT({
      sub: 'user_fixture', sid: `session_${organization}`, org_id: organization,
      client_id: auth.clientId, permissions: ['raiz:viewer:read', 'agenda:viewer:read'],
    }).setProtectedHeader({ alg: 'RS256', kid: key.kid }).setIssuer(auth.issuer)
      .setIssuedAt().setExpirationTime('5m').setJti(crypto.randomUUID()).sign(pair.privateKey);
    issued.set(organization, access);
    return Response.json({ access_token: access, refresh_token: `refresh-${organization}` });
  }, { preconnect: originalFetch.preconnect });

  const cli = (...args: string[]) => run(args, on);
  const json = async (...args: string[]) => JSON.parse(await cli(...args, '--json'));
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);
  try {
    await cli('auth', 'login', '--no-browser');
    expect(await json('auth', 'status')).toMatchObject({
      subject: 'user_fixture', organizationId: 'org_First', requiresLogin: false,
    });
    expect(checks).toBe(0);
    const status = await json('auth', 'status', '--check');
    expect(status.verified).toBe(true);
    expect(JSON.stringify(status)).not.toContain(issued.get(organization)!);
    expect(checks).toBe(1);
    await expect(json('org', 'use', 'org_Second')).rejects.toMatchObject({ reason: 'login_required' });
    organization = 'org_Wrong';
    await expect(cli('org', 'use', 'org_Second', '--no-browser')).rejects.toThrow('differs');
    expect(await json('org', 'list')).toEqual([{ id: 'org_First', current: true }]);

    organization = 'org_Second';
    await cli('org', 'use', organization, '--no-browser');
    expect(await json('org', 'list')).toEqual([
      { id: 'org_First', current: false }, { id: 'org_Second', current: true },
    ]);
    expect(calls).toEqual([]);
    await expect(cli('raiz', 'list-agents', '--organization', 'org_Missing')).rejects.toThrow('No saved login');
    expect(await json('raiz', 'list-agents', '--organization', 'org_First')).toMatchObject({ data: [], pageInfo: { hasNextPage: false } });
    await json('agenda', 'list-appointments');
    expect(calls.map((request) => [new URL(request.url).pathname, request.headers.get('authorization')])).toEqual([
      ['/v1/raiz/agents', `Bearer ${issued.get('org_First')}`],
      ['/v1/agenda/appointments', `Bearer ${issued.get('org_Second')}`],
    ]);
    expect((await json('auth', 'status')).organizationId).toBe('org_Second');
    expect(await json('org', 'use', 'org_First')).toEqual({ organizationId: 'org_First', outcome: 'selected' });
    expect((await json('auth', 'status')).organizationId).toBe('org_First');
    expect(await json('auth', 'logout')).toEqual({ profile: 'default', outcome: 'signed_out' });
    expect(ended).toEqual(['session_org_Wrong', 'session_org_First', 'session_org_Second']);
    expect(await json('auth', 'profiles')).toEqual([]);
  } finally {
    stderr.mockRestore();
  }
});
