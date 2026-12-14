import { spawn } from 'node:child_process';
import { win32 } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

import { ORGANIZATION_ID, USER_ID } from './config';
import type { AuthConfig } from './config';
import { refreshCanRepeat } from './credentials';
import type { Credentials, Login, Session } from './credentials';
import { DEVICE_GRANT, sessionIssuer, workosEndpoints } from './discovery';

function endpoints(config: AuthConfig) {
  const found = workosEndpoints(sessionIssuer(config.issuer));
  if (!found) {
    throw new Error('This profile does not sign in through WorkOS. Run arbol auth login');
  }
  return found;
}

/** WorkOS refused a request: its HTTP status and OAuth error code, never the body. */
class WorkosError extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(status: number, code: string | null) {
    super(`WorkOS answered ${status}${code ? ` (${code})` : ''}`);
    this.status = status;
    this.code = code;
  }
  /** Whether the same request may still succeed: WorkOS failed, timed out or is limiting requests. */
  get transient(): boolean {
    return this.status >= 500 || this.status === 429 || this.status === 408;
  }
}

/** One form request to WorkOS as a public client: the client id and no secret. */
async function post(url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new URLSearchParams(form),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const code = body?.error ?? body?.code;
    throw new WorkosError(response.status, typeof code === 'string' && /^\w{1,64}$/.test(code) ? code : null);
  }
  if (!body || typeof body !== 'object') {
    throw new Error('WorkOS answered something other than JSON');
  }
  return body;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  subject: string;
  organizationId: string | null;
  sessionId: string;
}

/** The tokens WorkOS answered, once its signature, issuer, client and expiry are verified. */
async function verified(config: AuthConfig, body: Record<string, unknown>): Promise<Tokens> {
  const { access_token: accessToken, refresh_token: refreshToken } = body;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string' || !refreshToken) {
    throw new Error('WorkOS answered without a session');
  }
  const keys = createRemoteJWKSet(new URL(endpoints(config).jwks), { timeoutDuration: 15_000 });
  const { payload } = await jwtVerify(accessToken, keys, {
    algorithms: ['RS256'],
    issuer: sessionIssuer(config.issuer),
    requiredClaims: ['sub', 'sid', 'client_id', 'iat', 'exp'],
  });
  const { sub, sid, client_id: clientId, org_id: organization, iat, exp } = payload;
  if (
    clientId !== config.clientId ||
    (payload.aud !== undefined && payload.aud !== config.clientId) ||
    typeof sid !== 'string' || !sid ||
    typeof sub !== 'string' || !USER_ID.test(sub) ||
    payload.act !== undefined || payload.impersonator !== undefined ||
    !Number.isSafeInteger(iat) || !iat || iat > Date.now() / 1000 + 30 ||
    !Number.isSafeInteger(exp) || !exp || exp <= iat ||
    !Array.isArray(payload.permissions) ||
    !payload.permissions.every((value) => typeof value === 'string' && value.length <= 255)
  ) {
    throw new errors.JWTClaimValidationFailed('Expected a WorkOS user session for the Arbol CLI', payload);
  }
  return {
    accessToken,
    refreshToken,
    expiresAt: exp * 1000,
    subject: sub,
    organizationId: typeof organization === 'string' && ORGANIZATION_ID.test(organization) ? organization : null,
    sessionId: sid,
  };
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

export interface SignInOptions {
  noBrowser?: boolean;
  /** The organization to sign in to; otherwise the one the person's browser session is in. */
  organizationId?: string;
  expectedSubject?: string;
  /**
   * Runs before the browser opens: reading the OS credential store there fails early when it is
   * unavailable, and creates the key sessions are sealed under, the one time it is written.
   */
  preflight?: () => Promise<unknown>;
}

/** The HTTPS page where the person approves the device. WorkOS hosts it on its AuthKit domain. */
function approvalPage(value: unknown): string {
  const page = typeof value === 'string' && URL.canParse(value) ? new URL(value) : null;
  if (page?.protocol !== 'https:' || page.username || page.password) {
    throw new Error('WorkOS answered without an HTTPS page to approve the device');
  }
  return page.href;
}

/** Ask for the session until the person approves the device, denies it or its code expires. */
async function approvedDevice(
  config: AuthConfig,
  deviceCode: string,
  { expiresIn, interval }: { expiresIn: number; interval: number }
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + expiresIn * 1000;
  let wait = interval;
  while (Date.now() + wait * 1000 < deadline) {
    await sleep(wait * 1000);
    try {
      return await post(endpoints(config).authenticate, {
        grant_type: DEVICE_GRANT,
        device_code: deviceCode,
        client_id: config.clientId,
      });
    } catch (error) {
      if (!(error instanceof WorkosError)) {
        // The answer may carry the session, and WorkOS gives it once: the next attempt says if it did.
        continue;
      }
      if (error.code === 'access_denied') {
        throw new Error('The device login was denied in the browser');
      }
      if (error.code === 'expired_token') {
        break;
      }
      if (error.code === 'slow_down') {
        wait += 5;
      } else if (error.code !== 'authorization_pending' && !error.transient) {
        throw error;
      }
    }
  }
  throw new Error('The device code expired. Run arbol auth login for a new code');
}

/**
 * Move a session the person just approved to the organization they asked for. WorkOS takes no
 * organization in a device authorization and approves the one the browser was last in, so the
 * organization is asked for in the refresh, where WorkOS checks the membership.
 */
async function moveToOrganization(config: AuthConfig, tokens: Tokens, organizationId: string): Promise<Tokens> {
  let response: Record<string, unknown>;
  try {
    response = await post(endpoints(config).authenticate, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
      client_id: config.clientId,
      organization_id: organizationId,
    });
  } catch (error) {
    if (error instanceof WorkosError && !error.transient) {
      const reason = error.code ? ` (${error.code})` : '';
      throw new Error(
        `WorkOS did not let this login into ${organizationId}${reason}. Check that you are a member of it`
      );
    }
    throw error;
  }
  const moved = await verified(config, response);
  if (moved.subject !== tokens.subject) {
    throw new Error('WorkOS answered with a different user');
  }
  if (moved.organizationId !== organizationId) {
    throw new Error('WorkOS answered with an organization that differs from the one requested');
  }
  return moved;
}

/**
 * Only a verified WorkOS org_id selects the tenant. The person names the organization here and approves
 * the device in AuthKit; a session in any other organization is moved or discarded before storage.
 */
export async function signIn(
  config: AuthConfig,
  { noBrowser = false, organizationId, expectedSubject, preflight }: SignInOptions
): Promise<Session> {
  await preflight?.();
  const device = await post(endpoints(config).device, { client_id: config.clientId });
  const { device_code: deviceCode, user_code: userCode, expires_in: expiresIn, interval } = device;
  if (
    typeof deviceCode !== 'string' || !deviceCode ||
    typeof userCode !== 'string' ||
    !/^[\w-]{1,64}$/.test(userCode) ||
    typeof expiresIn !== 'number' || !Number.isSafeInteger(expiresIn) || expiresIn <= 0
  ) {
    throw new Error('WorkOS answered without a device code');
  }
  const page = approvalPage(device.verification_uri);
  const complete = approvalPage(device.verification_uri_complete ?? device.verification_uri);
  if (new URL(page).origin !== new URL(complete).origin) {
    throw new Error('WorkOS returned conflicting device approval pages');
  }
  process.stderr.write(`Open ${page} and enter or confirm the code ${userCode}\n`);
  if (organizationId) {
    process.stderr.write(`Approve it in any organization: the CLI then signs in to ${organizationId}.\n`);
  }
  if (!noBrowser) openBrowser(complete);
  const approved = await approvedDevice(config, deviceCode, {
    expiresIn,
    interval: typeof interval === 'number' && interval > 0 ? interval : 5,
  });
  let tokens = await verified(config, approved);
  try {
    if (expectedSubject && tokens.subject !== expectedSubject) {
      throw new Error('The device was approved by a different user');
    }
    if (organizationId !== undefined && tokens.organizationId !== organizationId) {
      tokens = await moveToOrganization(config, tokens, organizationId);
    }
    if (!tokens.organizationId) {
      throw new Error('This login selected no organization. Choose an organization in WorkOS.');
    }
    return { ...tokens, organizationId: tokens.organizationId };
  } catch (error) {
    await endSession(config, tokens.sessionId);
    throw error;
  }
}

/** Save a verified session under a login profile and use it. */
export async function keep(credentials: Credentials, session: Session): Promise<void> {
  await credentials.locked(credentials.loginOf(session).key, () => credentials.save(session));
  process.stderr.write(`Signed in to ${session.organizationId}.\n`);
}

/** Sign in and keep the session under the same login profile, as `arbol auth switch` does. */
export async function login(
  credentials: Credentials,
  options: Omit<SignInOptions, 'preflight'>
): Promise<void> {
  await credentials.initialize();
  const signed = await signIn(credentials.config, {
    ...options,
    preflight: () => credentials.store.get(credentials.loginKey('keyring-preflight', 'any')),
  });
  await keep(credentials, signed);
}

/**
 * Ask WorkOS to end a session, which stops its refresh token; whether WorkOS answered. This is the
 * sign-out address a browser visits: it takes the session's id and no credential.
 */
export async function endSession(config: AuthConfig, sessionId: string): Promise<boolean> {
  try {
    const url = new URL(endpoints(config).logout);
    url.searchParams.set('session_id', sessionId);
    // Not followed: WorkOS ends the session and then sends a browser to the application's page.
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    await response.body?.cancel();
    return response.status < 400;
  } catch {
    return false;
  }
}

/**
 * Sign every organization of a login profile out: end each session at WorkOS, then remove it here.
 * Answers whether WorkOS answered every time; the local sessions are removed either way.
 */
export async function forgetAll(credentials: Credentials): Promise<boolean> {
  let confirmed = true;
  const logins = await credentials.logins();
  for (const login of logins) {
    await credentials.locked(login.key, async () => {
      const session = await credentials.session(login).catch(() => null);
      if (session) {
        const ended = await endSession(credentials.config, session.sessionId);
        if (!ended) confirmed = false;
      } else {
        confirmed = false;
      }
      await credentials.store.delete(login.key);
      await credentials.forget(login);
    });
  }
  return confirmed;
}

/** A renewal that changed who is signed in or where: it is never repeated. */
class RefreshRefused extends Error {}

/**
 * Whether a failed renewal leaves its refresh token worth sending again: the answer may have been lost
 * (the network dropped, it timed out, WorkOS failed) or WorkOS turned it away unread (429). WorkOS's
 * refusal and a renewal that changed the signed-in person are final answers.
 */
function refreshCanBeSentAgain(error: unknown): boolean {
  if (error instanceof WorkosError) return error.transient;
  // A temporary JWKS outage can follow a successful rotation. Keep the pending renewal in that case.
  if (error instanceof errors.JOSEError) {
    return error.code === errors.JOSEError.code || error instanceof errors.JWKSTimeout;
  }
  return !(error instanceof RefreshRefused);
}

/**
 * The login's access token, renewed under a cross-process lock when it is about to expire. WorkOS
 * rotates the refresh token on every renewal and its answer can be lost, so the session is marked
 * first, and a marked renewal is sent again with the same refresh token by this command or any later
 * one, however long ago it started:
 *
 * - inside WorkOS's window (REFRESH_REPEAT_MS) it answers with the very same tokens;
 * - after it, WorkOS renews a token it never received, and refuses one it already rotated.
 *
 * So a lost answer never leaves a profile stuck: the next command renews it, or WorkOS's refusal says
 * to sign in again.
 */
export async function accessToken(
  credentials: Credentials,
  selected?: Login,
  { check = false } = {}
): Promise<string> {
  const login = selected ?? (await credentials.active());
  const again = `run arbol auth login --profile ${credentials.profile}`;
  return credentials.locked(login.key, async () => {
    const session = await credentials.session(login);
    const repeating = session.refreshing === true;
    const { refreshToken } = session;
    if (!refreshToken) {
      throw new Error(`The session expired. Please ${again}`);
    }
    // An explicit check asks WorkOS about the session even when its access token is still fresh.
    if (!check && !repeating && session.expiresAt > Date.now() + 60_000) {
      return session.accessToken;
    }
    // A renewal sent again inside WorkOS's window keeps its first time; one sent after it may rotate the
    // token anew, so its window starts now.
    const insideWindow = repeating && refreshCanRepeat(session);
    const refreshStartedAt = insideWindow ? session.refreshStartedAt : Date.now();
    const marked: Session = { ...session, refreshing: true, refreshStartedAt };
    if (refreshStartedAt !== session.refreshStartedAt) {
      await credentials.store.set(login.key, JSON.stringify(marked));
    }
    const renew = async (): Promise<string> => {
      const response = await post(endpoints(credentials.config).authenticate, {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: credentials.config.clientId,
        organization_id: session.organizationId,
      });
      const tokens = await verified(credentials.config, response);
      if (
        tokens.subject !== session.subject ||
        tokens.organizationId !== session.organizationId ||
        tokens.sessionId !== session.sessionId
      ) {
        throw new RefreshRefused('Refresh changed the user, organization or session');
      }
      const renewed: Session = { ...tokens, organizationId: tokens.organizationId, refreshing: false };
      await credentials.store.set(login.key, JSON.stringify(renewed));
      return renewed.accessToken;
    };
    // WorkOS's refusal is final: the session keeps no refresh token, so it reads as ended.
    const refused = async (): Promise<Error> => {
      const ended: Session = {
        ...session,
        expiresAt: 0,
        refreshToken: undefined,
        refreshing: false,
        refreshStartedAt: undefined,
      };
      await credentials.store.set(login.key, JSON.stringify(ended));
      return new Error(`WorkOS refused the refresh; ${again}`);
    };
    try {
      return await renew();
    } catch (error) {
      if (!refreshCanBeSentAgain(error)) {
        throw await refused();
      }
    }
    // Briefly back off before replaying the same token within the rotation grace period.
    await sleep(200);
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
      'Could not renew the session with WorkOS right now; run the command again. The session is kept.'
    );
  });
}

export async function logout(credentials: Credentials, quiet = false): Promise<void> {
  const confirmed = await forgetAll(credentials);
  if (!confirmed) {
    throw new Error('Local credentials removed, but WorkOS did not confirm every sign-out');
  }
  if (!quiet) {
    process.stderr.write('Signed out of this profile. Existing access tokens expire normally.\n');
  }
}
