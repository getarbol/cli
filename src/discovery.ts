import { DEFAULT_SIGN_IN, origin, type AuthConfig } from './config';

/** The CLI's WorkOS application, which the API publishes as client metadata (RFC 7591) and its issuer. */
const CLIENT_METADATA = '/.well-known/oauth-client/arbol-cli';
/** The document is a few hundred bytes; anything far larger is not it. */
const MAX_BYTES = 256 * 1024;
export const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
export const CLIENT_ID = /^client_[A-Za-z0-9]{1,64}$/;
const ISSUER_PATH = /^\/user_management\/(client_[A-Za-z0-9]{1,64})$/;

const ARBOL_ISSUER_PATH = '/user_management/client_01KVHNC6MZY2ZJ30YRT8KNJD6T';

/** Old profiles use the original issuer as part of their keychain partition.
 * Resolve only this production environment's exact alias at the network boundary. */
export function sessionIssuer(issuer: string): string {
  return issuer === `https://api.workos.com${ARBOL_ISSUER_PATH}`
    ? `https://mango.getarbol.com${ARBOL_ISSUER_PATH}`
    : issuer;
}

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

/**
 * Where an issuer's endpoints and signing keys are. WorkOS names the environment's default client in
 * the issuer, which is not the CLI's own client, and signs every application's tokens with its keys.
 * Null when the value is not a WorkOS issuer.
 */
export function workosEndpoints(issuer: unknown) {
  if (typeof issuer !== 'string' || !URL.canParse(issuer)) {
    return null;
  }
  const url = new URL(issuer);
  const environmentClient = ISSUER_PATH.exec(url.pathname)?.[1];
  const trusted = url.origin === 'https://mango.getarbol.com' || url.origin === 'https://api.workos.com';
  if (!trusted || !environmentClient || issuer !== `${url.origin}${url.pathname}`) {
    return null;
  }
  return {
    device: `${url.origin}/user_management/authorize/device`,
    authenticate: `${url.origin}/user_management/authenticate`,
    logout: `${url.origin}/user_management/sessions/logout`,
    jwks: `${url.origin}/sso/jwks/${environmentClient}`,
  };
}

/**
 * Uva publishes one public native client. Never follow a redirect or derive endpoints
 * from a token. Only WorkOS may receive the device and refresh codes.
 */
export async function discover(api: string, fetcher: typeof fetch = fetch): Promise<AuthConfig> {
  const base = origin(api);
  // The origin is part of an existing profile's keychain identity. Keep it
  // stable while reading its public metadata from the replacement host.
  const publisher = base === 'https://api.getarbol.com' ? DEFAULT_SIGN_IN : base;
  const url = `${publisher}${CLIENT_METADATA}`;
  const client = await document(url, fetcher);
  const { client_id: clientId, issuer, grant_types: grants } = client;
  if (typeof issuer !== 'string' || !workosEndpoints(issuer)) {
    throw new Error(`${api} does not offer the CLI a WorkOS sign-in`);
  }
  if (typeof clientId !== 'string' || !CLIENT_ID.test(clientId)) {
    throw new Error(`${url} names no WorkOS client`);
  }
  if (client.token_endpoint_auth_method !== 'none' || 'client_secret' in client) {
    throw new Error('The Arbol CLI requires a public client without a secret');
  }
  if (
    (client.application_type !== undefined && client.application_type !== 'native') ||
    !Array.isArray(grants) ||
    grants.length !== 2 ||
    !grants.includes(DEVICE_GRANT) ||
    !grants.includes('refresh_token')
  ) {
    throw new Error('The Arbol CLI requires native device and refresh grants');
  }
  return { issuer, clientId, api: base };
}
