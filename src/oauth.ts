import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { win32 } from 'node:path';

import * as oauth from 'oauth4webapi';

import { ORGANIZATION_ID } from './config';
import type { AuthConfig } from './config';
import type { Credentials, Session } from './credentials';

async function authority(address: string): Promise<oauth.AuthorizationServer> {
  const issuer = new URL(address);
  return oauth.processDiscoveryResponse(
    issuer,
    await oauth.discoveryRequest(issuer, { signal: AbortSignal.timeout(15_000) })
  );
}
function client(config: AuthConfig): oauth.Client {
  return { client_id: config.clientId, id_token_signed_response_alg: 'RS256' };
}

/** Exchange the machine's secret once for a token bound to the requested organization. */
export async function machineAccessToken(
  resource: Pick<AuthConfig, 'issuer' | 'audience'>,
  credentials: { clientId: string; clientSecret: string; organizationId: string }
): Promise<string> {
  const server = await authority(resource.issuer);
  if (!server.token_endpoint || new URL(server.token_endpoint).origin !== new URL(resource.issuer).origin) {
    throw new Error('The machine token endpoint must belong to the configured issuer');
  }
  const machine = { client_id: credentials.clientId };
  const response = await oauth.clientCredentialsGrantRequest(
    server,
    machine,
    oauth.ClientSecretPost(credentials.clientSecret),
    { audience: resource.audience, organization: credentials.organizationId },
    { signal: AbortSignal.timeout(15_000) }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`The authorization server refused the machine token request (HTTP ${response.status})`);
  }
  let accessToken: string;
  let claims: { org_id?: unknown } | undefined;
  try {
    ({ access_token: accessToken } = await oauth.processClientCredentialsResponse(server, machine, response));
    const segments = accessToken.split('.');
    if (segments.length === 3 && segments[1]) {
      claims = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf-8'));
    }
  } catch {
    throw new Error('The authorization server returned an invalid machine access token');
  }
  // The API verifies the bearer and its scopes. This check prevents sending it to the wrong tenant.
  if (claims?.org_id !== credentials.organizationId) {
    throw new Error('The machine token does not match the requested organization');
  }
  return accessToken;
}

/** The system command that opens a URL in the default browser. */
function browserCommand(url: string): [string, string[]] {
  if (process.platform === 'darwin') {
    return ['open', [url]];
  }
  if (process.platform === 'win32') {
    // By its absolute path: a bare name would run a rundll32.exe in the current directory first.
    return [
      win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'),
      ['url.dll,FileProtocolHandler', url],
    ];
  }
  return ['xdg-open', [url]];
}
function openBrowser(url: string): void {
  const [command, args] = browserCommand(url);
  const child = spawn(command, args, { stdio: 'ignore' });
  child.on('error', () => process.stderr.write('Could not open a browser; open the displayed login URL.\n'));
  child.unref();
}

/** A session signed in to, not yet saved, and its organization's name if it could be read. */
export interface SignedIn {
  session: Session;
  organizationName: string | null;
}

export interface SignInOptions {
  noBrowser?: boolean;
  /** The organization to sign in to; otherwise the sign-in page asks, or takes the only one. */
  organizationId?: string;
  /** The organization's name, read with the new session's token; null if unknown. */
  nameOrganization?: (accessToken: string) => Promise<string | null>;
  /**
   * Runs before the browser opens: reading the OS credential store there fails early when it is
   * unavailable, and creates the key sessions are sealed under, the one time it is written.
   */
  preflight?: () => Promise<unknown>;
}

/**
 * Native public-client PKCE with a loopback callback. `arbol auth login` lets the sign-in page ask the person
 * which organization after they sign in (or take their only one); `arbol auth switch` passes the one
 * the person chose from their list, and single sign-on spares them the password. Either way
 * the session is for the organization the verified ID token names. Nothing is saved: the caller
 * decides which profile keeps it.
 */
export async function signIn(
  config: AuthConfig,
  { noBrowser = false, organizationId, nameOrganization = () => Promise.resolve(null), preflight }: SignInOptions = {}
): Promise<SignedIn> {
  await preflight?.();
  // The loopback address the client allows (RFC 8252), as the API's client document names it.
  const redirect = new URL(config.redirectUri);
  if (redirect.protocol !== 'http:' || redirect.hostname !== '127.0.0.1' || !redirect.port) {
    throw new Error('The CLI can only receive a login on a 127.0.0.1 loopback address');
  }
  const as = await authority(config.issuer);
  if (!as.authorization_endpoint) {
    throw new Error('Issuer has no authorization endpoint');
  }
  const verifier = oauth.generateRandomCodeVerifier();
  const state = oauth.generateRandomState();
  const nonce = oauth.generateRandomNonce();
  const authorization = new URL(as.authorization_endpoint);
  if (authorization.protocol !== 'https:') {
    throw new Error('Issuer authorization endpoint must use HTTPS');
  }
  for (const [key, value] of Object.entries({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scopes,
    audience: config.audience,
    ...(organizationId ? { organization: organizationId } : {}),
    state,
    nonce,
    code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
  })) {
    authorization.searchParams.set(key, value);
  }
  const callback = Promise.withResolvers<URLSearchParams>();
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', config.redirectUri);
    response.setHeader('cache-control', 'no-store');
    response.setHeader('content-type', 'text/plain; charset=utf-8');
    if (request.method !== 'GET' || url.pathname !== redirect.pathname || url.searchParams.get('state') !== state) {
      response.writeHead(400);
      response.end('Invalid login callback');
      return;
    }
    response.end(
      url.searchParams.has('error')
        ? 'Arbol login failed. Return to your terminal.'
        : 'Arbol login received. Return to your terminal.'
    );
    callback.resolve(url.searchParams);
  });
  // `once` rejects if the port cannot be bound, before anything waits on the browser.
  server.listen(Number(redirect.port), '127.0.0.1');
  await once(server, 'listening');
  const timeout = setTimeout(() => callback.reject(new Error('Browser login timed out')), 180_000);
  server.on('error', (error) => callback.reject(error));
  try {
    process.stderr.write(`Sign in to Arbol:\n${authorization.href}\n`);
    if (!noBrowser) {
      openBrowser(authorization.href);
    }
    const returned = await callback.promise;
    // The sign-in service names why it refused (an organization this app may not use, a denied consent…).
    const refusal = returned.get('error');
    if (refusal) {
      throw new Error(`The sign-in was refused: ${returned.get('error_description') ?? refusal}`);
    }
    const parameters = oauth.validateAuthResponse(as, client(config), returned, state);
    const response = await oauth.authorizationCodeGrantRequest(
      as,
      client(config),
      oauth.None(),
      parameters,
      config.redirectUri,
      verifier,
      { signal: AbortSignal.timeout(30_000) }
    );
    const tokens = await oauth.processAuthorizationCodeResponse(as, client(config), response, {
      expectedNonce: nonce,
      requireIdToken: true,
    });
    await oauth.validateApplicationLevelSignature(as, response, { signal: AbortSignal.timeout(15_000) });
    const claims = oauth.getValidatedIdTokenClaims(tokens);
    const organization = claims?.org_id;
    if (!claims || typeof organization !== 'string' || !ORGANIZATION_ID.test(organization)) {
      throw new Error(
        'This login selected no organization; ask your organization to give you access to Arbol'
      );
    }
    if (organizationId !== undefined && organization !== organizationId) {
      throw new Error('You were signed in to another organization than the one chosen');
    }
    if (typeof tokens.expires_in !== 'number' || tokens.expires_in <= 0) {
      throw new Error('Issuer omitted the access-token lifetime');
    }
    const session: Session = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + tokens.expires_in * 1000,
      subject: claims.sub,
      organizationId: organization,
    };
    return { session, organizationName: await nameOrganization(tokens.access_token).catch(() => null) };
  } finally {
    clearTimeout(timeout);
    server.closeAllConnections();
    server.close();
  }
}

/** Save a session under a login profile and use it. */
export async function keep(credentials: Credentials, { session, organizationName }: SignedIn): Promise<void> {
  await credentials.initialize();
  await credentials.locked(credentials.loginKey(session.subject, session.organizationId), () =>
    credentials.save(session, organizationName)
  );
  process.stderr.write(
    `Signed in to ${organizationName ?? session.organizationId}${organizationName ? ` (${session.organizationId})` : ''}.\n`
  );
}

/** Sign in and keep the session under the same login profile, as `arbol auth switch` does. */
export async function login(credentials: Credentials, options: Omit<SignInOptions, 'preflight'> = {}): Promise<void> {
  await credentials.initialize();
  const signed = await signIn(credentials.config, {
    ...options,
    preflight: () => credentials.store.get(credentials.loginKey('keyring-preflight', 'any')),
  });
  await keep(credentials, signed);
}

/** Ask the authorization server to revoke a refresh token; whether it confirmed. */
export async function revoke(config: AuthConfig, refreshToken: string): Promise<boolean> {
  try {
    const server = await authority(config.issuer);
    const response = await oauth.revocationRequest(server, client(config), oauth.None(), refreshToken, {
      signal: AbortSignal.timeout(15_000),
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Sign every organization of a login profile out: revoke each refresh token, then remove its session.
 * Answers whether every revocation was confirmed; the local sessions are removed either way.
 */
export async function forgetAll(credentials: Credentials): Promise<boolean> {
  let confirmed = true;
  for (const login of await credentials.logins()) {
    await credentials.locked(login.key, async () => {
      const session = await credentials.session(login).catch(() => null);
      if (session?.refreshToken && !(await revoke(credentials.config, session.refreshToken))) {
        confirmed = false;
      }
      await credentials.store.delete(login.key);
      await credentials.forget(login);
    });
  }
  return confirmed;
}

/** Refresh once under a cross-process lock. A lost rotating response forces reauthentication. */
export async function accessToken(credentials: Credentials): Promise<string> {
  const login = await credentials.active();
  const again = `run arbol auth login --profile ${credentials.profile}`;
  return credentials.locked(login.key, async () => {
    const session = await credentials.session(login);
    if (session.refreshing) {
      throw new Error(`A previous refresh has an unknown outcome; ${again}`);
    }
    // Only a renewable session needs the early refresh window.
    const refreshWindow = session.refreshToken ? 60_000 : 0;
    if (session.expiresAt > Date.now() + refreshWindow) {
      return session.accessToken;
    }
    if (!session.refreshToken) {
      throw new Error(`The session expired; ${again}`);
    }
    const as = await authority(credentials.config.issuer);
    await credentials.store.set(login.key, JSON.stringify({ ...session, refreshing: true }));
    try {
      const response = await oauth.refreshTokenGrantRequest(
        as,
        client(credentials.config),
        oauth.None(),
        session.refreshToken,
        { signal: AbortSignal.timeout(30_000) }
      );
      const tokens = await oauth.processRefreshTokenResponse(as, client(credentials.config), response);
      if (tokens.id_token) {
        await oauth.validateApplicationLevelSignature(as, response, { signal: AbortSignal.timeout(15_000) });
        const claims = oauth.getValidatedIdTokenClaims(tokens);
        if (!claims || claims.sub !== session.subject || claims.org_id !== session.organizationId) {
          throw new Error('Refresh changed the user or organization');
        }
      }
      if (typeof tokens.expires_in !== 'number' || tokens.expires_in <= 0) {
        throw new Error('Invalid refreshed token lifetime');
      }
      await credentials.store.set(
        login.key,
        JSON.stringify({
          ...session,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token ?? session.refreshToken,
          expiresAt: Date.now() + tokens.expires_in * 1000,
          refreshing: false,
        })
      );
      return tokens.access_token;
    } catch {
      throw new Error(`Refresh failed or its outcome is unknown. It was not retried; ${again}`);
    }
  });
}

export async function logout(credentials: Credentials): Promise<void> {
  const login = await credentials.active();
  await credentials.locked(login.key, async () => {
    const session = await credentials.session(login);
    let revokeFailed = false;
    try {
      if (session.refreshToken) {
        const as = await authority(credentials.config.issuer);
        const response = await oauth.revocationRequest(
          as,
          client(credentials.config),
          oauth.None(),
          session.refreshToken,
          { signal: AbortSignal.timeout(15_000) }
        );
        if (!response.ok) {
          revokeFailed = true;
        }
        await response.body?.cancel();
      }
    } catch {
      revokeFailed = true;
    }
    await credentials.store.delete(login.key);
    await credentials.forget(login);
    if (revokeFailed) {
      throw new Error(
        'Local credentials removed, but remote refresh-token revocation could not be confirmed'
      );
    }
    process.stderr.write(
      'Local credentials removed and refresh-token revocation requested. Existing access tokens expire normally.\n'
    );
  });
}
