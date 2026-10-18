import { describe, expect, test } from 'bun:test';

import { discover } from '../src/discovery';

const API = 'https://api.getarbol.com';
const RESOURCE = {
  resource: API,
  authorization_servers: ['https://auth.getarbol.com/'],
  scopes_supported: ['agenda:appointments:read'],
};
const CLIENT = {
  client_id: 'cliClient01',
  client_name: 'Arbol CLI',
  application_type: 'native',
  redirect_uris: ['http://127.0.0.1:43817/callback'],
  grant_types: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_method: 'none',
  scope: 'openid profile email offline_access agenda:appointments:read',
};

/** A fetch that answers the two discovery documents, and records how it was asked. */
function documents(resource: object = RESOURCE, client: object = CLIENT) {
  const requests: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    if (url === `${API}/.well-known/oauth-protected-resource`) {
      return Response.json(resource);
    }
    if (url === `${API}/.well-known/oauth-client/arbol-cli`) {
      return Response.json(client);
    }
    return new Response('not found', { status: 404 });
  }) as unknown as typeof fetch;
  return { fetcher, requests };
}

describe('discovery', () => {
  test('reads the authorization server from the resource metadata and the client from its document', async () => {
    const { fetcher, requests } = documents();
    expect(await discover(API, {}, fetcher)).toEqual({
      issuer: 'https://auth.getarbol.com/',
      clientId: 'cliClient01',
      audience: API,
      api: API,
      scopes: CLIENT.scope,
      redirectUri: 'http://127.0.0.1:43817/callback',
    });
    // Never followed somewhere else.
    expect(requests.map(({ init }) => init?.redirect)).toEqual(['error', 'error']);
  });

  test('ARBOL_SCOPES replaces the scopes the client document names', async () => {
    const { fetcher } = documents();
    const config = await discover(API, { ARBOL_SCOPES: 'openid offline_access' }, fetcher);
    expect(config.scopes).toBe('openid offline_access');
  });

  test('a client id may be a URL, as client metadata documents use', async () => {
    const { fetcher } = documents(RESOURCE, {
      ...CLIENT,
      client_id: 'https://api.getarbol.com/.well-known/oauth-client/arbol-cli',
    });
    expect((await discover(API, {}, fetcher)).clientId).toBe(
      'https://api.getarbol.com/.well-known/oauth-client/arbol-cli'
    );
  });

  test('refuses metadata about another resource, or an authorization server off HTTPS', async () => {
    await expect(
      discover(API, {}, documents({ ...RESOURCE, resource: 'https://api.example.com' }).fetcher)
    ).rejects.toThrow('describes another resource');
    await expect(
      discover(API, {}, documents({ ...RESOURCE, authorization_servers: ['http://auth.getarbol.com/'] }).fetcher)
    ).rejects.toThrow('no HTTPS authorization server');
  });

  test('refuses a client with a secret, a redirect off the loopback, or no openid scope', async () => {
    await expect(
      discover(API, {}, documents(RESOURCE, { ...CLIENT, token_endpoint_auth_method: 'client_secret_basic' }).fetcher)
    ).rejects.toThrow('public client');
    await expect(
      discover(API, {}, documents(RESOURCE, { ...CLIENT, redirect_uris: ['https://example.com/callback'] }).fetcher)
    ).rejects.toThrow('no loopback redirect');
    await expect(
      discover(API, {}, documents(RESOURCE, { ...CLIENT, scope: 'profile' }).fetcher)
    ).rejects.toThrow('openid');
  });

  test('an API that answers no client document cannot be signed in to', async () => {
    const fetcher = (async (url: string) =>
      url.endsWith('/oauth-protected-resource')
        ? Response.json(RESOURCE)
        : new Response('not found', { status: 404 })) as unknown as typeof fetch;
    await expect(discover(API, {}, fetcher)).rejects.toThrow('answered 404');
  });
});
