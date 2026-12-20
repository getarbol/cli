import { describe, expect, test } from 'bun:test';

import { chosenSignIn } from '../src/config';
import { discover, sessionIssuer, workosEndpoints } from '../src/discovery';

const API = 'https://uva.getarbol.com';
const ISSUER = 'https://mango.getarbol.com/user_management/client_01ENVIRONMENT';
const CLIENT = {
  client_id: 'client_01ARBOLCLI',
  client_name: 'Arbol CLI',
  application_type: 'native',
  grant_types: ['urn:ietf:params:oauth:grant-type:device_code', 'refresh_token'],
  issuer: ISSUER,
  token_endpoint_auth_method: 'none',
};

/** A fetch that answers the client document, and records how it was asked. */
function documents(client: object = CLIENT) {
  const requests: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return url === `${API}/.well-known/oauth-client/arbol-cli`
      ? Response.json(client)
      : new Response('not found', { status: 404 });
  }) as unknown as typeof fetch;
  return { fetcher, requests };
}

describe('discovery', () => {
  test('discovers new and existing production logins on Uva without moving saved sessions', async () => {
    const { fetcher, requests } = documents();
    const legacy = 'https://api.getarbol.com';
    expect(chosenSignIn({})).toBe(API);
    expect(chosenSignIn({ ARBOL_SIGN_IN_URL: 'https://custom.example' })).toBe('https://custom.example');
    expect((await discover(legacy, fetcher)).api).toBe(legacy);
    expect(requests.map(({ url }) => url)).toEqual([API + '/.well-known/oauth-client/arbol-cli']);
  });

  test("reads the CLI's WorkOS application and issuer from the API's client document", async () => {
    const { fetcher, requests } = documents();
    expect(await discover(API, fetcher)).toEqual({ issuer: ISSUER, clientId: 'client_01ARBOLCLI', api: API });
    // Never followed somewhere else.
    expect(requests.map(({ init }) => init?.redirect)).toEqual(['error']);
  });

  test("takes the endpoints from the issuer's origin and the keys from its client", () => {
    expect(workosEndpoints(ISSUER)).toEqual({
      device: 'https://mango.getarbol.com/user_management/authorize/device',
      authenticate: 'https://mango.getarbol.com/user_management/authenticate',
      logout: 'https://mango.getarbol.com/user_management/sessions/logout',
      jwks: 'https://mango.getarbol.com/sso/jwks/client_01ENVIRONMENT',
    });
  });

  test('renews existing production profiles without redirecting other WorkOS environments', () => {
    const previous = 'https://api.workos.com/user_management/client_01KVHNC6MZY2ZJ30YRT8KNJD6T';
    expect(sessionIssuer(previous)).toBe('https://mango.getarbol.com/user_management/client_01KVHNC6MZY2ZJ30YRT8KNJD6T');
    expect(workosEndpoints(sessionIssuer(previous))?.authenticate).toBe('https://mango.getarbol.com/user_management/authenticate');
    expect(sessionIssuer(ISSUER)).toBe(ISSUER);
    const sandbox = 'https://api.workos.com/user_management/client_SANDBOX';
    expect(sessionIssuer(sandbox)).toBe(sandbox);
  });

  test('refuses an issuer that is missing or not a WorkOS one over HTTPS', async () => {
    for (const issuer of [
      undefined,
      'https://mango.getarbol.com.example.org/user_management/client_01ENVIRONMENT',
      'https://id.getarbol.com',
      'https://untrusted.invalid/user_management/client_01ENVIRONMENT',
      'http://mango.getarbol.com/user_management/client_01ENVIRONMENT',
      'https://user@mango.getarbol.com/user_management/client_01ENVIRONMENT',
      `${ISSUER}?x=1`,
      `${ISSUER}/`,
    ]) {
      await expect(discover(API, documents({ ...CLIENT, issuer }).fetcher)).rejects.toThrow(
        'does not offer the CLI a WorkOS sign-in'
      );
    }
  });

  test('requires a WorkOS client that is public', async () => {
    await expect(discover(API, documents({ ...CLIENT, client_id: 'cliClient01' }).fetcher)).rejects.toThrow(
      'names no WorkOS client'
    );
    await expect(
      discover(API, documents({ ...CLIENT, token_endpoint_auth_method: 'client_secret_basic' }).fetcher)
    ).rejects.toThrow('public client');
  });

  test('refuses secrets and missing or additional grants', async () => {
    for (const change of [
      { client_secret: 'synthetic' },
      { application_type: 'web' },
      { grant_types: undefined },
      { grant_types: ['refresh_token'] },
      { grant_types: [...CLIENT.grant_types, 'client_credentials'] },
    ]) {
      await expect(discover(API, documents({ ...CLIENT, ...change }).fetcher)).rejects.toThrow();
    }
  });

  test('an API that answers no client document cannot be signed in to', async () => {
    const fetcher = (async () => new Response('not found', { status: 404 })) as unknown as typeof fetch;
    await expect(discover(API, fetcher)).rejects.toThrow('answered 404');
  });
});
