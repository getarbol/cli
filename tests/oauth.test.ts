import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as oauth from 'oauth4webapi';
import { Credentials } from '../src/credentials';
import type { SecretStore } from '../src/credentials';
import { login, accessToken, logout } from '../src/oauth';

test('native PKCE takes the organization the sign-in chooses, serializes rotation and never retries a lost refresh', async () => {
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
    redirectUri: 'http://127.0.0.1:43817/callback',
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
  let authorization: URL | undefined;
  let exchanged = 0;
  let refreshes = 0;
  let revocations = 0;
  let loseRefresh = false;
  let wrongOrganization = false;
  let callbackWork: Promise<unknown> | undefined;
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
        nonce: authorization?.searchParams.get('nonce'),
        org_id: wrongOrganization ? 'org_wrong' : 'org_fixture',
      })
    ).toString('base64url');
    const value = `${header}.${payload}`;
    return `${value}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(value))).toString('base64url')}`;
  }
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('http://127.0.0.1:43817/')) {
        return originalFetch(input, init);
      }
      if (url === `${config.issuer}.well-known/openid-configuration`) {
        return Response.json({
          issuer: config.issuer,
          authorization_endpoint: `${config.issuer}authorize`,
          token_endpoint: `${config.issuer}oauth/token`,
          jwks_uri: `${config.issuer}jwks`,
          revocation_endpoint: `${config.issuer}oauth/revoke`,
          id_token_signing_alg_values_supported: ['RS256'],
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
        if (params.get('grant_type') === 'authorization_code') {
          exchanged++;
          expect(params.get('redirect_uri')).toBe(config.redirectUri);
          expect(await oauth.calculatePKCECodeChallenge(params.get('code_verifier') ?? '')).toBe(
            authorization?.searchParams.get('code_challenge') as string
          );
          return Response.json({
            access_token: 'synthetic-access',
            refresh_token: 'synthetic-refresh',
            token_type: 'Bearer',
            expires_in: 300,
            id_token: await token(),
          });
        }
        refreshes++;
        if (loseRefresh) {
          throw new Error('Synthetic lost rotating response');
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
    const line = String(chunk)
      .split('\n')
      .find((part) => part.startsWith(`${config.issuer}authorize?`));
    if (line) {
      authorization = new URL(line);
      callbackWork = (async () => {
        const invalid = await originalFetch(`${config.redirectUri}?code=fixture&state=wrong`);
        expect(invalid.status).toBe(400);
        await originalFetch(
          `${config.redirectUri}?code=fixture&state=${authorization?.searchParams.get('state')}`
        );
      })();
    }
    return true;
  }) as typeof process.stderr.write;
  try {
    // The sign-in chooses the organization: the request names none, and the session is for the signed one.
    await login(credentials, { noBrowser: true });
    await callbackWork;
    expect(authorization?.searchParams.has('organization')).toBe(false);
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
    loseRefresh = true;
    await store.set(profile.key, JSON.stringify({ ...session, expiresAt: 0 }));
    await expect(accessToken(credentials)).rejects.toThrow('not retried');
    await expect(accessToken(credentials)).rejects.toThrow('previous refresh');
    expect(refreshes).toBe(2);
    wrongOrganization = true;
    // arbol auth switch names the organization the person chose; another one signed in is refused.
    await expect(login(credentials, { noBrowser: true, organizationId: 'org_fixture' })).rejects.toThrow(
      'another organization than the one chosen'
    );
    expect(authorization?.searchParams.get('organization')).toBe('org_fixture');
    await callbackWork;
    expect((await credentials.session(profile)).refreshing).toBe(true);
    await logout(credentials);
    expect(revocations).toBe(1);
    expect(await store.get(profile.key)).toBeNull();
  } finally {
    globalThis.fetch = originalFetch;
    process.stderr.write = originalWrite;
    await rm(directory, { recursive: true, force: true });
  }
});
