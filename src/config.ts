/** The Arbol API, unless ARBOL_API_URL names another deployment's. */
export const DEFAULT_API = 'https://api.getarbol.com';
export const USER_ID = /^user_[A-Za-z0-9]+$/;
export const ORGANIZATION_ID = /^org_[A-Za-z0-9]+$/;

/** How to sign in to one Arbol API, as the API itself describes it (`./discovery`). */
export interface AuthConfig {
  /** Who signs WorkOS's access tokens: `https://mango.getarbol.com/user_management/client_…`. */
  issuer: string;
  /** The CLI's AuthKit application (a public client, with no secret). */
  clientId: string;
  /** The API's origin, where commands are sent. */
  api: string;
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

/** The HTTPS deployment a person chooses when signing in. */
export function chosenApi(env: NodeJS.ProcessEnv = process.env): string {
  return origin(env.ARBOL_API_URL ?? DEFAULT_API);
}
