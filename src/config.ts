/** The Arbol API, unless ARBOL_API_URL names another deployment's. */
export const DEFAULT_API = 'https://api.getarbol.com';
export const ORGANIZATION_ID = /^org_[A-Za-z0-9]+$/;

/** How to sign in to one Arbol API, as the API itself describes it (`./discovery`). */
export interface AuthConfig {
  /** The authorization server the API's resource metadata names. */
  issuer: string;
  /** The CLI's public client at that server (PKCE, no secret). */
  clientId: string;
  /** The API's resource identifier, which tokens are issued for. */
  audience: string;
  /** The API's origin, where commands are sent. */
  api: string;
  scopes: string;
  /** The loopback address a login returns to. */
  redirectUri: string;
}

/** An HTTPS origin, with nothing after it. */
export function origin(raw: string): string {
  const value = new URL(raw);
  if (
    value.protocol !== 'https:' ||
    value.username ||
    value.password ||
    value.pathname !== '/' ||
    value.search ||
    value.hash
  ) {
    throw new Error('Arbol API URLs must be HTTPS origins');
  }
  return value.origin;
}

/**
 * The API a new profile or an API key from the environment is for: ARBOL_API_URL, an operator's
 * choice of a trusted deployment, else the Arbol API.
 */
export function chosenApi(env: NodeJS.ProcessEnv = process.env): string {
  return origin(env.ARBOL_API_URL ?? DEFAULT_API);
}
