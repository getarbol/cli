/** Where commands are sent: Uva, the Arbol API's router, unless ARBOL_API_URL names another deployment. */
export const DEFAULT_API = 'https://uva.getarbol.com';
// Uva publishes the public WorkOS client alongside the API contract.
export const DEFAULT_SIGN_IN = DEFAULT_API;
export const USER_ID = /^user_[A-Za-z0-9]+$/;
export const ORGANIZATION_ID = /^org_[A-Za-z0-9]+$/;

/** How to sign in to one Arbol API, as the API itself describes it (`./discovery`). */
export interface AuthConfig {
  /** Who signs WorkOS's access tokens: `https://mango.getarbol.com/user_management/client_…`. */
  issuer: string;
  /** The CLI's AuthKit application (a public client, with no secret). */
  clientId: string;
  /** The origin that published this sign-in (ARBOL_SIGN_IN_URL); with the issuer and client it names
   * the profile's sessions. Commands go to ARBOL_API_URL instead. */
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

/** The HTTPS deployment commands are sent to. */
export function chosenApi(env: NodeJS.ProcessEnv = process.env): string {
  return origin(env.ARBOL_API_URL ?? DEFAULT_API);
}

/** The HTTPS deployment a person signs in through when making a profile. */
export function chosenSignIn(env: NodeJS.ProcessEnv = process.env): string {
  return origin(env.ARBOL_SIGN_IN_URL ?? DEFAULT_SIGN_IN);
}
