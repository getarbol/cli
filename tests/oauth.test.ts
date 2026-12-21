import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Credentials, sessionRequiresLogin } from '../src/credentials';
import type { SecretStore } from '../src/credentials';
import { login, accessToken, logout, signIn } from '../src/oauth';

test('a WorkOS device sign-in keeps only the signed organization, serializes rotation and survives a lost refresh', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arbol-oauth-protocol-'));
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
  const origin = 'https://api.workos.com';
  const config = {
    issuer: `${origin}/user_management/client_01ENVIRONMENT`,
    clientId: 'client_01ARBOLCLI',
    api: 'https://uva.getarbol.com',
  };
  const credentials = new Credentials(config, { profile: 'default', store, root: directory });
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const publicKey = {
    ...(await crypto.subtle.exportKey('jwk', pair.publicKey)),
    kid: 'local-fixture',
    alg: 'RS256',
    use: 'sig',
  };
  const originalFetch = globalThis.fetch;
  const originalWrite = process.stderr.write.bind(process.stderr);
  let output = '';
  let polls = 0;
  let pending = 0;
  let refreshes = 0;
  let loseRefresh = 0;
  let refuseRefresh = false;
  let overrides: Record<string, unknown> = {};
  let wrongSignature = false;
  let keysUnavailable = false;
  let pollError: string | undefined;
  let organization: string | undefined = 'org_01WORKOS';
  /** The organization the next refresh asks for; `moves` says whether WorkOS answers in it. */
  let requested = 'org_01WORKOS';
  let moves = false;
  const ended: (string | null)[] = [];
  async function session(refreshToken: string): Promise<Response> {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'local-fixture' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: config.issuer,
        sub: 'user_fixture',
        sid: 'session_fixture',
        client_id: config.clientId,
        permissions: ['raiz:viewer:read'],
        org_id: organization,
        jti: refreshToken,
        iat: now,
        exp: now + 300,
        ...overrides,
      })
    ).toString('base64url');
    const value = `${header}.${payload}`;
    const signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      pair.privateKey,
      new TextEncoder().encode(value)
    );
    if (wrongSignature) new Uint8Array(signature)[0] ^= 1;
    return Response.json({
      access_token: `${value}.${Buffer.from(signature).toString('base64url')}`,
      refresh_token: refreshToken,
      organization_id: 'org_UNSIGNED',
    });
  }
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(new Headers(init?.headers).has('authorization')).toBe(false);
      const form = new URLSearchParams(String(init?.body ?? ''));
      switch (url.href.split('?')[0]) {
        case `${origin}/user_management/authorize/device`:
          expect([...form]).toEqual([['client_id', config.clientId]]);
          return Response.json({
            device_code: 'fixture-private',
            user_code: 'FIXT-URE1',
            verification_uri: 'https://fixture.authkit.app/device',
            verification_uri_complete: 'https://fixture.authkit.app/device?user_code=FIXT-URE1',
            expires_in: 60,
            interval: 0.01,
          });
        case `${origin}/sso/jwks/client_01ENVIRONMENT`:
          if (keysUnavailable) return new Response(null, { status: 503 });
          return Response.json({ keys: [publicKey] });
        case `${origin}/user_management/sessions/logout`:
          ended.push(url.searchParams.get('session_id'));
          return new Response(null, { status: 302, headers: { location: 'https://getarbol.com' } });
        case `${origin}/user_management/authenticate`:
          expect(form.get('client_id')).toBe(config.clientId);
          expect(form.get('client_secret')).toBeNull();
          if (form.get('grant_type') === 'urn:ietf:params:oauth:grant-type:device_code') {
            polls++;
            if (pollError) return Response.json({ error: pollError }, { status: 400 });
            expect(form.get('device_code')).toBe('fixture-private');
            if (pending > 0) {
              pending--;
              return Response.json({ error: 'authorization_pending' }, { status: 400 });
            }
            return await session('first-refresh');
          }
          expect(form.get('grant_type')).toBe('refresh_token');
          expect(form.get('organization_id')).toBe(requested);
          refreshes++;
          if (refuseRefresh) {
            return Response.json({ error: 'invalid_grant' }, { status: 400 });
          }
          if (loseRefresh > 0) {
            loseRefresh--;
            throw new TypeError('Synthetic lost rotating response');
          }
          if (moves) organization = requested;
          return await session(`rotated-${refreshes}`);
        default:
          throw new Error(`Unexpected protocol URL: ${url}`);
      }
    },
    { preconnect: originalFetch.preconnect }
  );
  process.stderr.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  try {
    pending = 2;
    await login(credentials, { noBrowser: true });
    expect(polls).toBe(3);
    expect(output).toContain('FIXT-URE1');
    expect(output).not.toContain('fixture-private');
    const profile = await credentials.active();
    expect(profile.organizationId).toBe('org_01WORKOS');
    let saved = await credentials.session(profile);
    expect(saved).toMatchObject({
      subject: 'user_fixture',
      sessionId: 'session_fixture',
      organizationId: 'org_01WORKOS',
      refreshToken: 'first-refresh',
    });
    const expire = async (change: object = {}) =>
      store.set(profile.key, JSON.stringify({ ...saved, expiresAt: 0, ...change }));

    // Two commands at once renew once.
    await expire();
    const [one, two] = await Promise.all([accessToken(credentials), accessToken(credentials)]);
    expect(one).toBe(two);
    expect(refreshes).toBe(1);
    saved = await credentials.session(profile);
    expect(saved.refreshToken).toBe('rotated-1');

    // A lost answer is sent again at once with the same token, and the session goes on.
    loseRefresh = 1;
    await expire();
    await accessToken(credentials);
    expect(refreshes).toBe(3);
    saved = await credentials.session(profile);
    expect(saved.refreshing).toBe(false);

    // Lost every time: the session keeps its refresh token and its marker, and still needs no sign-in.
    loseRefresh = Number.POSITIVE_INFINITY;
    await expire();
    await expect(accessToken(credentials)).rejects.toThrow('run the command again');
    expect(refreshes).toBe(5);
    saved = await credentials.session(profile);
    expect(saved.refreshing).toBe(true);
    expect(sessionRequiresLogin(saved)).toBe(false);

    // Long past WorkOS's window the next command still sends it, and a token never received renews.
    loseRefresh = 0;
    await expire({ refreshStartedAt: Date.now() - 60_000 });
    await accessToken(credentials);
    expect(refreshes).toBe(6);
    saved = await credentials.session(profile);
    expect(saved.refreshing).toBe(false);

    // If the key set is temporarily unavailable, keep the original token to recover the rotation.
    keysUnavailable = true;
    await expire();
    await expect(accessToken(credentials)).rejects.toThrow('run the command again');
    expect((await credentials.session(profile)).refreshToken).toBe(saved.refreshToken);
    keysUnavailable = false;
    await accessToken(credentials);
    saved = await credentials.session(profile);
    expect(saved.refreshing).toBe(false);

    // A renewal that moved to another organization is refused, and so is one WorkOS refuses.
    for (const refuse of [
      () => (organization = 'org_01OTHER'),
      () => (overrides = { sub: 'user_other' }),
      () => (overrides = { sid: 'session_other' }),
      () => (refuseRefresh = true),
    ]) {
      refuse();
      await expire();
      await expect(accessToken(credentials)).rejects.toThrow('refused the refresh');
      const over = await credentials.session(profile);
      expect(over.refreshToken).toBeUndefined();
      expect(sessionRequiresLogin(over)).toBe(true);
      organization = 'org_01WORKOS';
      overrides = {};
    }
    refuseRefresh = false;
    await store.set(profile.key, JSON.stringify(saved));

    // The browser approves the organization it was last in; the CLI moves to the one requested.
    requested = 'org_another';
    moves = true;
    const moved = await signIn(config, { noBrowser: true, organizationId: 'org_another' });
    expect(moved.organizationId).toBe('org_another');
    expect(output).toContain('signs in to org_another');
    expect(ended).toEqual([]);
    organization = 'org_01WORKOS';
    moves = false;

    // Reject an unexpected tenant or user even when WorkOS approved the device.
    await expect(
      login(credentials, { noBrowser: true, organizationId: 'org_another' })
    ).rejects.toThrow('differs from the one requested');
    requested = 'org_01WORKOS';
    await expect(
      login(credentials, { noBrowser: true, expectedSubject: 'user_other' })
    ).rejects.toThrow('different user');
    for (organization of [undefined, 'tenant_wrong']) {
      await expect(login(credentials, { noBrowser: true })).rejects.toThrow('no organization');
    }
    organization = 'org_01WORKOS';
    expect(ended).toEqual(Array(4).fill('session_fixture'));

    // These are signed by the fixture key but do not represent a direct user session for this CLI.
    for (overrides of [
      { client_id: 'client_01ANOTHER' },
      { aud: 'client_other' },
      { sub: 'machine' },
      { act: {} },
      { impersonator: {} },
      { sid: '' },
      { permissions: [false] },
      { iat: Math.floor(Date.now() / 1000) + 90 },
      { exp: 1 },
      { iss: 'https://other.invalid' },
    ]) {
      await expect(login(credentials, { noBrowser: true })).rejects.toThrow();
    }
    overrides = {};
    wrongSignature = true;
    await expect(login(credentials, { noBrowser: true })).rejects.toThrow('signature');
    wrongSignature = false;
    pollError = 'access_denied';
    await expect(login(credentials, { noBrowser: true })).rejects.toThrow('denied');
    pollError = 'expired_token';
    await expect(login(credentials, { noBrowser: true })).rejects.toThrow('expired');
    expect((await credentials.session(profile)).refreshToken).toBe(saved.refreshToken);

    await logout(credentials);
    expect(ended).toHaveLength(5);
    expect(await store.get(profile.key)).toBeNull();
    expect(await credentials.logins()).toEqual([]);
  } finally {
    globalThis.fetch = originalFetch;
    process.stderr.write = originalWrite;
    await rm(directory, { recursive: true, force: true });
  }
});
