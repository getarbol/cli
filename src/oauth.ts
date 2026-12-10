import { spawn } from 'node:child_process';
import { win32 } from 'node:path';

import * as oauth from 'oauth4webapi';
import * as oidc from 'openid-client';

import { ORGANIZATION_ID } from './config';
import type { AuthConfig } from './config';
import { refreshCanRepeat } from './credentials';
import type { Credentials, Login, Session } from './credentials';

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
  expectedSubject?: string;
  /**
   * Runs before the browser opens: reading the OS credential store there fails early when it is
   * unavailable, and creates the key sessions are sealed under, the one time it is written.
   */
  preflight?: () => Promise<unknown>;
}

async function approvedOrganizations(
  issuer: string,
  token: string
): Promise<NonNullable<Session['organizations']>> {
  const response = await fetch(new URL('/api/auth/authorized-organizations', issuer), {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error('Could not read the organizations approved in Arbol ID');
  }
  const body = (await response.json()) as { organizations?: { id: string; name: string }[] };
  if (
    !Array.isArray(body.organizations) ||
    !body.organizations.every(
      (org) =>
        org && typeof org.id === 'string' && ORGANIZATION_ID.test(org.id) && typeof org.name === 'string'
    )
  ) {
    throw new Error('Invalid authorized organizations from Arbol ID');
  }
  return body.organizations;
}

/** The person approves the device in Arbol ID. Only its signed ID token selects the local login. */
export async function signIn(
  config: AuthConfig,
  { noBrowser = false, organizationId, expectedSubject, preflight }: SignInOptions = {}
): Promise<SignedIn> {
  await preflight?.();
  const as = await authority(config.issuer);
  if (!as.device_authorization_endpoint) {
    throw new Error('This issuer does not offer device authorization for the CLI');
  }
  const provider = new oidc.Configuration(as, config.clientId, client(config), oidc.None());
  oidc.enableNonRepudiationChecks(provider);
  const device = await oidc.initiateDeviceAuthorization(provider, {
    scope: config.scopes,
    resource: config.audience,
  });
  const verify = new URL(device.verification_uri);
  const complete = new URL(device.verification_uri_complete ?? device.verification_uri);
  for (const page of [verify, complete]) {
    if (
      page.protocol !== 'https:' ||
      page.origin !== new URL(as.issuer).origin ||
      page.username ||
      page.password
    ) {
      throw new Error('The device verification page must be on the HTTPS issuer');
    }
  }
  process.stderr.write(
    `Open ${verify.href} and check that Arbol ID shows the code ${device.user_code}\n`
  );
  process.stderr.write('For scripts and CI, use an API key instead: arbol auth api-key\n');
  if (organizationId) process.stderr.write(`Select organization ${organizationId} in Arbol ID.\n`);
  if (!noBrowser) openBrowser(complete.href);
  const tokens = await oidc.pollDeviceAuthorizationGrant(provider, device).catch((error: unknown) => {
    if (error instanceof oidc.ResponseBodyError && error.error === 'access_denied') {
      throw new Error('The device login was denied in Arbol ID');
    }
    if (
      (error instanceof oidc.ResponseBodyError && error.error === 'expired_token') ||
      (error instanceof oidc.ClientError && error.code === 'OAUTH_TIMEOUT')
    ) {
      throw new Error('The device code expired. Run arbol auth login for a new code');
    }
    throw error;
  });
  const claims = tokens.claims();
  if (expectedSubject && claims?.sub !== expectedSubject) {
    throw new Error('The device was approved by a different user');
  }
  let organization = claims?.org_id;
  let organizations: Session['organizations'];
  let organizationName = typeof claims?.org_name === 'string' ? claims.org_name : null;
  if (typeof claims?.arbol_organization_grant === 'string') {
    organizations = await approvedOrganizations(as.issuer, tokens.access_token);
    const selected = organizationId
      ? organizations.find((org) => org.id === organizationId)
      : organizations[0];
    organization = selected?.id;
    organizationName = selected?.name ?? null;
  }
  if (!claims || typeof organization !== 'string' || !ORGANIZATION_ID.test(organization)) {
    throw new Error('This login selected no organization; ask your organization to give you access to Arbol');
  }
  if (organizationId !== undefined && organization !== organizationId) {
    throw new Error('You were signed in to another organization than the one chosen');
  }
  if (typeof tokens.expires_in !== 'number' || tokens.expires_in <= 0) {
    throw new Error('Issuer omitted the access-token lifetime');
  }
  const session: Session = {
    organizations,
    organizationGrant:
      typeof claims.arbol_organization_grant === 'string' ? claims.arbol_organization_grant : undefined,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
    subject: claims.sub,
    organizationId: organization,
  };
  return { session, organizationName };
}

/** Save a session under a login profile and use it. */
export async function keep(credentials: Credentials, { session, organizationName }: SignedIn): Promise<void> {
  await credentials.initialize();
  await credentials.locked(credentials.loginOf(session).key, () =>
    credentials.save(session, organizationName)
  );
  if (session.organizations)
    process.stderr.write(
      `Authorized ${session.organizations.length} organizations. Use arbol org use to switch.\n`
    );
  process.stderr.write(
    `Signed in to ${organizationName ?? session.organizationId}${organizationName ? ` (${session.organizationId})` : ''}.\n`
  );
}

/** Sign in and keep the session under the same login profile, as `arbol auth switch` does. */
export async function login(
  credentials: Credentials,
  options: Omit<SignInOptions, 'preflight'> = {}
): Promise<void> {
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
  const logins = await credentials.logins();
  const grants = new Map(logins.map((entry) => [entry.key, entry]));
  for (const login of grants.values()) {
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

/** A renewal Identity answered and refused, or one that changed who is signed in: it is never repeated. */
class RefreshRefused extends Error {}

/**
 * Whether a failed renewal leaves its refresh token worth sending again: the answer may have been lost
 * (the network dropped, it timed out, Identity failed) or Identity turned it away unread (429). Identity's
 * refusal and a renewal that changed the signed-in person are final answers.
 */
function refreshCanBeSentAgain(error: unknown): boolean {
  if (error instanceof RefreshRefused) {
    return false;
  }
  if (error instanceof oauth.ResponseBodyError) {
    return error.status >= 500 || error.status === 429;
  }
  return true;
}

/**
 * Refresh under a cross-process lock. The rotating response can be lost after Identity rotated the
 * token, so the session is marked first, and a marked renewal is sent again with the same refresh token
 * by this command or any later one, however long ago it started:
 *
 * - inside Identity's window (REFRESH_REPEAT_MS) Identity answers it with the very same tokens;
 * - after it, Identity renews a token it never received, and refuses one it already rotated. For the CLI
 *   that refusal ends only this sign-in's grant, which the lost answer had already made unusable, never
 *   the person's other profiles (`onTokenRevoked` in Arbol ID).
 *
 * So a lost answer never leaves a profile stuck: the next command renews it, or Identity's refusal says to
 * sign in again. A session lasts as long as Identity's refresh token: thirty days after its last renewal.
 */
async function currentSession(credentials: Credentials, login: Login): Promise<Session> {
  const again = `run arbol auth login --profile ${credentials.profile}`;
  return credentials.locked(login.key, async () => {
    const session = await credentials.session(login);
    const repeating = session.refreshing === true;
    // Only a renewable session needs the early refresh window.
    const refreshWindow = session.refreshToken ? 60_000 : 0;
    if (!repeating && session.expiresAt > Date.now() + refreshWindow) {
      return session;
    }
    if (!session.refreshToken) {
      throw new Error(`The session expired; ${again}`);
    }
    const as = await authority(credentials.config.issuer);
    // A renewal sent again inside Identity's window keeps its first time; one sent after it may rotate the
    // token anew, so its window starts now.
    const insideWindow = repeating && refreshCanRepeat(session);
    const refreshStartedAt = insideWindow ? session.refreshStartedAt : Date.now();
    const marked: Session = { ...session, refreshing: true, refreshStartedAt };
    if (refreshStartedAt !== session.refreshStartedAt) {
      await credentials.store.set(login.key, JSON.stringify(marked));
    }
    const refreshToken = session.refreshToken;
    const renew = async (): Promise<Session> => {
      const response = await oauth.refreshTokenGrantRequest(
        as,
        client(credentials.config),
        oauth.None(),
        refreshToken,
        { signal: AbortSignal.timeout(15_000) }
      );
      const tokens = await oauth.processRefreshTokenResponse(as, client(credentials.config), response);
      if (tokens.id_token) {
        await oauth.validateApplicationLevelSignature(as, response, { signal: AbortSignal.timeout(15_000) });
        const claims = oauth.getValidatedIdTokenClaims(tokens);
        if (
          !claims ||
          claims.sub !== session.subject ||
          (session.organizations
            ? claims.arbol_organization_grant !== session.organizationGrant
            : claims.org_id !== session.organizationId)
        ) {
          throw new RefreshRefused('Refresh changed the user or organization');
        }
      }
      if (typeof tokens.expires_in !== 'number' || tokens.expires_in <= 0) {
        throw new RefreshRefused('Invalid refreshed token lifetime');
      }
      const renewed: Session = {
        ...session,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token ?? refreshToken,
        expiresAt: Date.now() + tokens.expires_in * 1000,
        refreshing: false,
        refreshStartedAt: undefined,
      };
      await credentials.store.set(login.key, JSON.stringify(renewed));
      return renewed;
    };
    // Identity's refusal is final: the session keeps no refresh token, so it reads as ended.
    const refused = async (): Promise<Error> => {
      const ended: Session = {
        ...session,
        refreshToken: undefined,
        refreshing: false,
        refreshStartedAt: undefined,
      };
      await credentials.store.set(login.key, JSON.stringify(ended));
      return new Error(`Arbol ID refused the refresh; ${again}`);
    };
    try {
      return await renew();
    } catch (error) {
      if (!refreshCanBeSentAgain(error)) {
        throw await refused();
      }
    }
    // Sent once more, at once, while Identity still answers it with the same tokens.
    if (refreshCanRepeat(marked)) {
      try {
        return await renew();
      } catch (error) {
        if (!refreshCanBeSentAgain(error)) {
          throw await refused();
        }
      }
    }
    // The session stays marked with its refresh token, and the next command sends it again.
    throw new Error(
      'Could not renew the session with Arbol ID right now; run the command again. The session is kept.'
    );
  });
}

/** Multi-organization profiles may read their approved memberships even after losing their default one. */
export async function approvedMemberships(credentials: Credentials) {
  const login = await credentials.active();
  const session = await currentSession(credentials, login);
  if (!session.organizations) {
    return null;
  }
  const approved = await approvedOrganizations(credentials.config.issuer, session.accessToken);
  return approved.map((org) => ({ ...org, current: org.id === login.organizationId }));
}

export async function accessToken(credentials: Credentials, selected?: Login): Promise<string> {
  const login = selected ?? (await credentials.active());
  const current = await currentSession(credentials, login);
  if (!current.organizations) {
    return current.accessToken;
  }
  const as = await authority(credentials.config.issuer);
  const exchange = await oauth.genericTokenEndpointRequest(
    as,
    client(credentials.config),
    oauth.None(),
    'urn:ietf:params:oauth:grant-type:token-exchange',
    new URLSearchParams({
      subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      subject_token: current.accessToken,
      resource: credentials.config.audience,
      organization: login.organizationId,
    }),
    { signal: AbortSignal.timeout(15_000) }
  );
  const result = await oauth.processGenericTokenEndpointResponse(as, client(credentials.config), exchange);
  return result.access_token;
}

export async function logout(credentials: Credentials, quiet = false): Promise<void> {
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
    if (!quiet) {
      process.stderr.write(
        'Local credentials removed and refresh-token revocation requested. Existing access tokens expire normally.\n'
      );
    }
  });
}
