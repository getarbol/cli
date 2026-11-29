import type { AuthConfig } from './config';

/** The resource metadata of an OAuth-protected API (RFC 9728). */
const RESOURCE_METADATA = '/.well-known/oauth-protected-resource';
/** The CLI's client at the API's authorization server, in RFC 7591 client metadata. */
const CLIENT_METADATA = '/.well-known/oauth-client/arbol-cli';
/** Both documents are a few kilobytes; anything far larger is not one of them. */
const MAX_BYTES = 256 * 1024;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** One discovery document: a JSON object, over HTTPS, without redirects, bounded in size and time. */
async function document(url: string, fetcher: typeof fetch): Promise<Json> {
  const response = await fetcher(url, {
    headers: { accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`${url} answered ${response.status}`);
  }
  const text = await response.text();
  if (text.length > MAX_BYTES) {
    throw new Error(`${url} is not a discovery document`);
  }
  const value: unknown = JSON.parse(text);
  if (!isObject(value)) {
    throw new Error(`${url} is not a discovery document`);
  }
  return value;
}

/** An HTTPS URL with no credentials, query or fragment: an issuer or a client id that is a URL. */
function httpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

/** A loopback redirect a native app may listen on (RFC 8252): http://127.0.0.1:<port>/<path>. */
function loopback(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port !== '' && !url.search;
  } catch {
    return false;
  }
}

/** The issuer and audience the API names in its protected resource metadata. */
export async function discoverResource(api: string, fetcher: typeof fetch = fetch) {
  const resource = await document(`${api}${RESOURCE_METADATA}`, fetcher);
  // The metadata must be about the API it was read from (RFC 9728, section 3.3).
  if (resource.resource !== api) {
    throw new Error(`${api}${RESOURCE_METADATA} describes another resource`);
  }
  const [issuer] = Array.isArray(resource.authorization_servers) ? resource.authorization_servers : [];
  if (!httpsUrl(issuer)) {
    throw new Error(`${api} names no HTTPS authorization server`);
  }
  return { issuer, audience: api };
}

/**
 * How to sign in to an Arbol API, discovered from the API itself the way an MCP client does: its
 * resource metadata names the resource tokens are issued for and the authorization server, and its
 * client document the CLI's public client, the loopback address a login returns to and the scopes to
 * ask for. Only the API's origin is configured; the authorization server's own metadata is read when
 * signing in (`./oauth`).
 */
export async function discover(
  api: string,
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch
): Promise<AuthConfig> {
  const [resource, client] = await Promise.all([
    discoverResource(api, fetcher),
    document(`${api}${CLIENT_METADATA}`, fetcher),
  ]);
  // An opaque id, or a URL once the authorization server reads client metadata documents.
  const clientId = client.client_id;
  if (typeof clientId !== 'string' || !(/^[\w.-]{1,128}$/.test(clientId) || httpsUrl(clientId))) {
    throw new Error(`${api}${CLIENT_METADATA} names no client`);
  }
  if (client.token_endpoint_auth_method !== 'none') {
    throw new Error('The Arbol CLI signs in as a public client, with no secret');
  }
  const redirectUri = (Array.isArray(client.redirect_uris) ? client.redirect_uris : []).find(loopback);
  if (!redirectUri) {
    throw new Error(`${api}${CLIENT_METADATA} names no loopback redirect`);
  }
  const scopes = env.ARBOL_SCOPES ?? client.scope;
  if (typeof scopes !== 'string' || !scopes.split(' ').includes('openid')) {
    throw new Error('The scopes to ask for must include openid');
  }
  return { ...resource, clientId, scopes, api, redirectUri };
}
