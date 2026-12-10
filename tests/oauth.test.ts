import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Credentials, sessionRequiresLogin } from '../src/credentials';
import type { SecretStore } from '../src/credentials';
import { login, accessToken, logout } from '../src/oauth';

test('device authorization takes the organization the sign-in chooses, serializes rotation and never retries a lost refresh', async () => {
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
  const config = {
    issuer: 'https://auth.fixture.invalid/',
    clientId: 'native-fixture',
    audience: 'https://api.getarbol.com',
    api: 'https://api.getarbol.com',
    scopes: 'openid offline_access',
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
  let exchanged = 0;
  let refreshes = 0;
  let revocations = 0;
  let loseRefresh = 0;
  let refuseRefresh = false;
  let wrongOrganization = false;
  let multiple = false;
  async function token(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'local-fixture' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: config.issuer,
        aud: config.clientId,
        sub: 'user_fixture',
        iat: now,
        exp: now + 300,
        ...(multiple
          ? { arbol_organization_grant: 'orgset_fixture' }
          : { org_id: wrongOrganization ? 'org_wrong' : 'org_fixture' }),
      })
    ).toString('base64url');
    const value = `${header}.${payload}`;
    return `${value}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(value))).toString('base64url')}`;
  }
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === `${config.issuer}.well-known/openid-configuration`) {
        return Response.json({
          issuer: config.issuer,
          device_authorization_endpoint: `${config.issuer}device/code`,
          token_endpoint: `${config.issuer}oauth/token`,
          jwks_uri: `${config.issuer}jwks`,
          revocation_endpoint: `${config.issuer}oauth/revoke`,
          id_token_signing_alg_values_supported: ['RS256'],
        });
      }
      if (url === `${config.issuer}device/code`) {
        const body = new URLSearchParams(String(init?.body));
        expect(body.get('resource')).toBe(config.audience);
        expect(body.get('scope')).toBe(config.scopes);
        expect(body.get('client_id')).toBe(config.clientId);
        return Response.json({
          device_code: 'fixture-private',
          user_code: 'FIXTURE1',
          verification_uri: `${config.issuer}device`,
          expires_in: 60,
          interval: 1,
        });
      }
      if (url === `${config.issuer}api/auth/authorized-organizations`) {
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer synthetic-access');
        return Response.json({
          organizations: [
            { id: 'org_alpha', name: 'Alpha' },
            { id: 'org_bravo', name: 'Bravo' },
          ],
        });
      }
      if (url === `${config.issuer}jwks`) {
        return Response.json({ keys: [publicKey] });
      }
      if (url === `${config.issuer}oauth/revoke`) {
        revocations++;
        return new Response(null, { status: 200 });
      }
      if (url === `${config.issuer}oauth/token`) {
        const params = new URLSearchParams(String(init?.body));
        expect(params.get('client_secret')).toBeNull();
        if (params.get('grant_type') === 'urn:ietf:params:oauth:grant-type:device_code') {
          exchanged++;
          expect(params.get('device_code')).toBe('fixture-private');
          return Response.json({
            access_token: 'synthetic-access',
            refresh_token: 'synthetic-refresh',
            token_type: 'Bearer',
            expires_in: 300,
            id_token: await token(),
          });
        }
        if (params.get('grant_type') === 'urn:ietf:params:oauth:grant-type:token-exchange') {
          expect(params.get('subject_token')).toBe('synthetic-access');
          return Response.json({
            access_token: `organization-${params.get('organization')}`,
            token_type: 'Bearer',
            expires_in: 60,
          });
        }
        refreshes++;
        if (refuseRefresh) {
          return Response.json({ error: 'invalid_grant' }, { status: 400 });
        }
        if (loseRefresh > 0) {
          loseRefresh--;
          throw new TypeError('Synthetic lost rotating response');
        }
        return Response.json({
          access_token: 'synthetic-renewed',
          refresh_token: 'synthetic-rotated',
          token_type: 'Bearer',
          expires_in: 300,
        });
      }
      throw new Error(`Unexpected protocol URL: ${url}`);
    },
    { preconnect: originalFetch.preconnect }
  );
  process.stderr.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  try {
    // The sign-in chooses the organization: the request names none, and the session is for the signed one.
    await login(credentials, { noBrowser: true });
    expect(output).toContain('FIXTURE1');
    expect(output).not.toContain('fixture-private');
    expect(exchanged).toBe(1);
    const profile = await credentials.active();
    expect(profile.organizationId).toBe('org_fixture');
    let session = await credentials.session(profile);
    await store.set(profile.key, JSON.stringify({ ...session, expiresAt: 0 }));
    expect(await Promise.all([accessToken(credentials), accessToken(credentials)])).toEqual([
      'synthetic-renewed',
      'synthetic-renewed',
    ]);
    expect(refreshes).toBe(1);
    session = await credentials.session(profile);
    expect(session.refreshToken).toBe('synthetic-rotated');
    // A lost answer is sent again at once with the same token, and the session goes on.
    loseRefresh = 1;
    await store.set(profile.key, JSON.stringify({ ...session, expiresAt: 0 }));
    expect(await accessToken(credentials)).toBe('synthetic-renewed');
    expect(refreshes).toBe(3);
    session = await credentials.session(profile);
    expect(session.refreshing).toBe(false);
    // Lost every time: the session keeps its refresh token and its marker, and still needs no sign-in.
    loseRefresh = Number.POSITIVE_INFINITY;
    await store.set(profile.key, JSON.stringify({ ...session, expiresAt: 0 }));
    await expect(accessToken(credentials)).rejects.toThrow('run the command again');
    expect(refreshes).toBe(5);
    session = await credentials.session(profile);
    expect(session.refreshing).toBe(true);
    expect(sessionRequiresLogin(session)).toBe(false);
    // Long past Identity's window the next command still sends it, and a token Identity never received renews.
    loseRefresh = 0;
    await store.set(profile.key, JSON.stringify({ ...session, refreshStartedAt: Date.now() - 60_000 }));
    expect(await accessToken(credentials)).toBe('synthetic-renewed');
    expect(refreshes).toBe(6);
    session = await credentials.session(profile);
    expect(session.refreshing).toBe(false);
    // Identity's refusal is final: the session ends, and only a new sign-in renews it.
    refuseRefresh = true;
    await store.set(profile.key, JSON.stringify({ ...session, expiresAt: 0 }));
    await expect(accessToken(credentials)).rejects.toThrow('refused the refresh');
    expect(refreshes).toBe(7);
    session = await credentials.session(profile);
    expect(session.refreshToken).toBeUndefined();
    expect(sessionRequiresLogin(session)).toBe(true);
    refuseRefresh = false;
    await store.set(profile.key, JSON.stringify({ ...session, refreshToken: 'synthetic-rotated' }));
    wrongOrganization = true;
    // arbol auth switch names the organization the person chose; another one signed in is refused.
    await expect(login(credentials, { noBrowser: true, organizationId: 'org_fixture' })).rejects.toThrow(
      'another organization than the one chosen'
    );
    expect(output).toContain('Select organization org_fixture');
    expect((await credentials.session(profile)).refreshToken).toBe('synthetic-rotated');
    await logout(credentials);
    expect(revocations).toBe(1);
    expect(await store.get(profile.key)).toBeNull();
    multiple = true;
    await login(credentials, { noBrowser: true });
    const alpha = await credentials.active();
    const bravo = await credentials.select('org_bravo');
    expect(bravo.key).toBe(alpha.key);
    expect(await accessToken(credentials, bravo)).toBe('organization-org_bravo');
    expect((await credentials.active()).organizationId).toBe('org_alpha');
    await credentials.use(bravo);
    expect(await accessToken(credentials)).toBe('organization-org_bravo');
    await expect(credentials.select('org_future')).rejects.toThrow('No saved login');
    await logout(credentials);
    expect(await credentials.logins()).toEqual([]);
    expect(revocations).toBe(2);
  } finally {
    globalThis.fetch = originalFetch;
    process.stderr.write = originalWrite;
    await rm(directory, { recursive: true, force: true });
  }
});
