#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { ApiError, createClient } from '@arbol-ai/sdk';
import addFormats from 'ajv-formats';
import Ajv2020 from 'ajv/dist/2020.js';

import { chosenApi, ORGANIZATION_ID } from './config';
import type { AuthConfig } from './config';
import {
  CONNECTION_FLAGS,
  ConnectionRefusal,
  CONNECTIONS,
  CONNECTIONS_HELP,
  listConnectionTools,
  runConnectionTool,
  toolRunRequest,
  toolsListRequest,
  validSegment,
} from './connections';
import { Credentials, sessionRequiresLogin } from './credentials';
import { discover, discoverResource } from './discovery';
import { commands as generatedCommands, schemaComponents } from './generated/commands';
import generation from './generated/generation.json' with { type: 'json' };
import { accessToken, approvedMemberships, forgetAll, keep, login, logout, revoke, signIn } from './oauth';
import type { SignedIn } from './oauth';
import {
  accountOperatorCommands,
  accountOperatorRequest,
  callAccountOperator,
  isAccountOperator,
  OperatorRefusal,
} from './operator/account-connections';
import {
  callStaffOperation,
  GRANT_HOME_SUPERADMINISTRATOR,
  RETIRE_ORGANIZATION,
  staffCommands,
  staffRequest,
} from './operator/staff-operations';
import { Profiles, validProfileName } from './profiles';
import type { Profile } from './profiles';
import type { KeyStore } from './storage';

/** The package's version, set by the build (`scripts/build.ts`); a run from source is `dev`. */
declare const ARBOL_CLI_VERSION: string | undefined;
const VERSION = typeof ARBOL_CLI_VERSION === 'string' ? ARBOL_CLI_VERSION : 'dev';
/** The API release the commands were generated from. */
const RELEASE = generation.release;
const commands = { ...generatedCommands, ...accountOperatorCommands, ...staffCommands };
/** Forge names the SDK properties; public operation names can contain hyphenated namespaces. */
const SDK_PATHS = new Map<string, readonly string[]>(
  Object.values(commands).map((command) => [command.operation, command.sdkPath])
);

/** The services this release serves, as their commands spell them: one word each (`saludtotal`). */
const SERVICES = [...new Set(Object.keys(commands).map((name) => name.split(' ')[0]))].toSorted();
/**
 * A service's published id, as the API, MCP and older releases of this CLI spell it (`salud-total`),
 * and the word its commands use now. Either one runs the command; help shows the word.
 */
const SERVICE_IDS = new Map<string, string>(
  Object.entries(commands).map(([name, command]) => [
    command.operation.split('.')[0] ?? '',
    name.split(' ')[0] ?? '',
  ])
);

/** The words as the commands spell them: a service typed by its published id becomes its command word. */
function commandWords(words: string[]): string[] {
  const [first, ...rest] = words;
  const service = first === undefined ? undefined : SERVICE_IDS.get(first);
  return service === undefined ? words : [service, ...rest];
}

const HELP = `Arbol CLI ${VERSION} (Arbol API ${RELEASE}): the Arbol platform from your terminal.

Usage
  arbol <command> [flags]

Auth
  auth login [--no-browser]       Sign in with a device code on any browser
  auth api-key                    Save an API key (arb_live_…), read from stdin, as a profile
  auth profiles [--json]          Your profiles; * marks the default
  auth use <profile>              Make a profile the default
  auth status [--check] [--json]  Show the selected credential and verify it with --check
  auth logout                     Sign out, or forget the profile's API key

Organizations
  org list [--json]               List your organizations and mark the active one
  org use [<name|org_…>]          Change the default organization for this login profile
  auth switch [<name|org_…>]      Alias for org use

Operations
  <service> <resource> <verb>     Run one; arbol <service> lists its commands

Your organization's own servers (a person's login, never an API key; arbol connections --help)
  connections tools list <connectionId>          The tools a connection offers
  connections tools run <connectionId> <tool>    Run one, with --arguments <json> or --input <file|->

Services
  ${SERVICES.join(', ')}

Flags
  --profile <name>                The profile to use or save (default: ARBOL_PROFILE, then the default)
  --organization <org_…>          Use a saved organization for just this command
  --input <file|->                JSON input (- reads stdin); flags override its fields
  --api-key-stdin                 Read an API key (arb_live_…) from stdin, for this command only
  --json                          Machine-readable output for auth status, auth profiles and org list
  --dry-run                       Show the request without sending it
  -y, --yes                       Confirm a deletion without asking
  -h, --help                      Help for any command
  -v, --version                   Print the version

Examples
  arbol auth login
  arbol org list
  arbol org use org_example
  arbol agenda appointments list --limit 25
  arbol auth api-key --profile ci < /secure/path/arbol-key
  arbol visoft connections list --profile ci
  ARBOL_API_KEY=… arbol sura appointments lookup --help

Machine commands take an API key from --api-key-stdin or ARBOL_API_KEY. Without a key,
commands use the profile --profile or ARBOL_PROFILE names, then the default profile.
A login's session and a saved API key are sealed on this machine. Sign-in is discovered from
the API (ARBOL_API_URL, else https://api.getarbol.com). Requests are never retried.
More at https://github.com/getarbol/project-arbol-cli
`;

/** A mistake in how the command was typed: exit code 2, as POSIX tools do. */
class UsageError extends Error {
  override name = 'UsageError';
}

/** `arb_live_<client id>_<client secret>`, as the API reads it. */
const API_KEY = /^arb_(?:live|test)_([A-Za-z0-9]{16,64})_[A-Za-z0-9_-]{32,128}$/;

type Command = (typeof commands)[keyof typeof commands];
type Field = Command['fields'][number] & { choices?: readonly unknown[]; default?: unknown };
const GLOBAL = {
  check: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  json: { type: 'boolean' },
  yes: { type: 'boolean', short: 'y' },
  'dry-run': { type: 'boolean' },
  'no-browser': { type: 'boolean' },
  'api-key-stdin': { type: 'boolean' },
  input: { type: 'string' },
  organization: { type: 'string' },
  profile: { type: 'string' },
} as const;

async function stdin(limit: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) {
      throw new Error('Standard input exceeds the allowed size');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf-8');
}
async function boundedFile(path: string, limit = 16 * 1024 * 1024): Promise<Buffer> {
  const data = await readFile(path);
  if (data.length > limit) {
    throw new Error('Input file exceeds the allowed size');
  }
  return data;
}
/** The command named by the leading words; its id, if any, follows it. */
function findCommand(words: string[]): { name: string; command: Command } | null {
  for (const length of [3, 2]) {
    const name = words.slice(0, length).join(' ');
    if (words.length >= length && Object.hasOwn(commands, name)) {
      return { name, command: commands[name as keyof typeof commands] };
    }
  }
  return null;
}
function flagValue(field: Field, value: string): unknown {
  const parsed = parseFlag(field, value);
  // A closed list of values is checked here, so the person reads which ones, not a schema error.
  const values = Array.isArray(parsed) ? parsed : [parsed];
  if (field.choices && !values.every((item) => field.choices?.includes(item))) {
    throw new UsageError(`--${field.flag} must be one of ${field.choices.join(', ')}`);
  }
  return parsed;
}

function parseFlag(field: Field, value: string): unknown {
  // Widened on purpose: a release may not use every kind, and the CLI must still read any of them.
  const kind: string = field.kind;
  switch (kind) {
    case 'integer':
    case 'number': {
      const number = Number(value);
      if (!value || !Number.isFinite(number) || (kind === 'integer' && !Number.isInteger(number))) {
        throw new UsageError(`--${field.flag} must be a ${kind}`);
      }
      return number;
    }
    case 'boolean': {
      if (value !== 'true' && value !== 'false') {
        throw new UsageError(`--${field.flag} must be true or false`);
      }
      return value === 'true';
    }
    case 'list': {
      return value.split(',').filter(Boolean);
    }
    default: {
      return value;
    }
  }
}
/** One flag in a command's help: its kind, whether it is required, its values and its default. */
function flagHelp(field: Field): string {
  const notes = [
    field.required ? 'required' : '',
    field.choices ? `one of ${field.choices.join(', ')}` : '',
    field.default === undefined ? '' : `default ${JSON.stringify(field.default)}`,
  ].filter(Boolean);
  return `  --${field.flag} <${field.kind}>${notes.length ? ` (${notes.join('; ')})` : ''}${field.description ? `\n      ${field.description}` : ''}`;
}

function usage(name: string, command: Command): string {
  const fields: Field[] = [...command.fields];
  const required = fields.filter((field) => field.required);
  const example = [
    `arbol ${name}`,
    ...(command.pathField ? [`<${command.pathField}>`] : []),
    ...required.map((field) => `--${field.flag} ${field.choices?.[0] ?? `<${field.kind}>`}`),
  ].join(' ');
  return [
    `${command.title}${command.description ? `\n\n${command.description}` : ''}`,
    '',
    `Usage\n  arbol ${name}${command.pathField ? ` <${command.pathField}>` : ''} [flags] [--input input.json]`,
    ...(fields.length ? ['', `Flags\n${fields.map(flagHelp).join('\n')}`] : []),
    '',
    `Example\n  ${example}`,
    ...(command.confirmation ? ['', 'It asks for confirmation; --yes confirms it in a script.'] : []),
    '',
    `It calls ${command.operation}${command.effect === 'read' ? '' : ` (${command.effect})`}. --dry-run shows the request without sending it.`,
    '',
  ].join('\n');
}

/** Every command under a prefix such as `agenda` or `agenda appointments`, or null when none is. */
function group(words: string[]): string | null {
  const prefix = `${words.join(' ')} `;
  const names = Object.keys(commands).filter(
    (name) => name.startsWith(prefix) && !commands[name as keyof typeof commands].hidden
  );
  if (!words.length || !names.length) {
    return null;
  }
  const usages = names.map((name) => {
    const command = commands[name as keyof typeof commands];
    return {
      line: `arbol ${name}${command.pathField ? ` <${command.pathField}>` : ''}`,
      title: command.title,
    };
  });
  const width = Math.max(...usages.map(({ line }) => line.length));
  const lines = usages.map(({ line, title }) => `  ${line.padEnd(width)}  ${title}`);
  return `${lines.join('\n')}\n\nRun one with --help to see its fields.\n`;
}

/** Where the CLI keeps its profiles and sessions, and the OS key's store; tests give their own. */
export interface Environment {
  root?: string;
  keys?: KeyStore;
}

export async function main(argv: string[], { root, keys }: Environment = {}): Promise<void> {
  // A first, lenient pass finds the command wherever its flags are; the strict pass then knows its fields.
  const words = commandWords(
    parseArgs({ args: argv, allowPositionals: true, strict: false, options: GLOBAL }).positionals
  );
  const found = words[0] === 'auth' || words[0] === 'org' ? null : findCommand(words);
  // `arbol connections …`: an organization's own servers (./connections), which take one more flag.
  const servers = words[0] === CONNECTIONS;
  const fieldOptions = Object.fromEntries(
    (found?.command.fields ?? []).map((field) => [field.flag, { type: 'string' as const }])
  );
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: { ...GLOBAL, ...fieldOptions, ...(servers ? CONNECTION_FLAGS : {}) },
    });
  } catch (error) {
    throw new UsageError(`${error instanceof Error ? error.message : String(error)}\nRun arbol --help.`);
  }
  const { values } = parsed;
  const positionals = commandWords(parsed.positionals);
  if (values.version) {
    process.stdout.write(`arbol ${VERSION} (Arbol API ${RELEASE})\n`);
    return;
  }
  const listing = found ? null : group(positionals);
  if (listing) {
    process.stdout.write(listing);
    return;
  }
  if (
    !positionals.length ||
    (values.help && !found && !servers) ||
    ((positionals[0] === 'auth' || positionals[0] === 'org') && positionals.length === 1)
  ) {
    process.stdout.write(HELP);
    return;
  }
  if (values.help && found) {
    process.stdout.write(usage(found.name, found.command));
    return;
  }
  const profiles = new Profiles({ root, keys });
  const credentialsFor = (name: string, auth: AuthConfig) =>
    new Credentials(auth, { profile: name, root, keys });
  // The profile named for this command: --profile, else ARBOL_PROFILE; otherwise the default.
  const named = values.profile ?? process.env.ARBOL_PROFILE;
  if (named !== undefined) {
    validProfileName(named);
  }
  /** The profile a command uses, or null when there is none to use. */
  const selected = async (): Promise<{ name: string; profile: Profile } | null> => {
    const name = named ?? (await profiles.defaultName());
    if (name === null) {
      return null;
    }
    const profile = await profiles.get(name);
    if (!profile) {
      throw new UsageError(`There is no profile ${name}; arbol auth profiles lists yours`);
    }
    return { name, profile };
  };
  const required = async (): Promise<{ name: string; profile: Profile }> => {
    const chosen = await selected();
    if (!chosen) {
      throw new Error(
        'No profile to use: run arbol auth login, or save an API key with arbol auth api-key --profile <name>'
      );
    }
    return chosen;
  };
  const machine = Boolean(values['api-key-stdin'] || process.env.ARBOL_API_KEY);
  const { organization } = values;
  const authStatus = positionals[0] === 'auth' && positionals[1] === 'status';
  if (values.check && !authStatus) {
    throw new UsageError('--check applies to arbol auth status');
  }
  if (organization !== undefined && !ORGANIZATION_ID.test(organization)) {
    throw new UsageError('--organization requires an exact organization id');
  }
  if (organization !== undefined && machine) {
    throw new UsageError('--organization selects a saved user login and cannot be combined with an API key');
  }
  if (organization !== undefined && !authStatus && !found && !servers) {
    throw new UsageError('--organization applies to operations and auth status; use org use to change the default');
  }
  const legacyMachine =
    process.env.ARBOL_M2M_CLIENT_ID !== undefined || process.env.ARBOL_M2M_CLIENT_SECRET !== undefined;
  if (legacyMachine && !machine) {
    throw new UsageError(
      'Replace ARBOL_M2M credentials with an Arbol API key in ARBOL_API_KEY or --api-key-stdin'
    );
  }
  if (machine && values.profile) {
    throw new UsageError('A machine credential and --profile both name a credential');
  }
  if (servers) {
    const flags: ConnectionFlags = {
      arguments: (values as Record<string, unknown>).arguments as string | undefined,
      dryRun: values['dry-run'],
      help: values.help,
      input: values.input,
      json: values.json,
      noBrowser: values['no-browser'],
      organization,
    };
    await connectionCommand(positionals, flags, { machine, selected, required, credentialsFor });
    return;
  }
  if (positionals[0] === 'org' && positionals[1] !== 'use') {
    if (
      positionals[1] !== 'list' ||
      positionals.length !== 2 ||
      values.input ||
      values['api-key-stdin'] ||
      values['dry-run'] ||
      values.yes ||
      values['no-browser']
    ) {
      throw new UsageError('Use arbol org list [--json] or arbol org use [<name|org_…>] [--no-browser]');
    }
    const { name, profile } = await required();
    if (profile.kind !== 'login') {
      throw new UsageError(`Profile ${name} holds an API key, which belongs to one organization`);
    }
    const organizations = await memberships(credentialsFor(name, profile.auth));
    if (values.json || !process.stdout.isTTY) {
      process.stdout.write(`${JSON.stringify(organizations)}\n`);
    } else if (organizations.length === 0) {
      process.stdout.write('No organizations.\n');
    } else {
      const lines = organizations.map(({ current, id, name }) => `${current ? '*' : ' '} ${name} (${id})`);
      process.stdout.write(`${lines.join('\n')}\n`);
    }
    return;
  }
  if (positionals[0] === 'auth' || positionals[0] === 'org') {
    const action = positionals[0] === 'org' ? 'switch' : positionals[1];
    if (values.input || values['api-key-stdin']) {
      throw new UsageError(
        'Auth commands accept neither operation input nor --api-key-stdin; arbol auth api-key reads a key from stdin'
      );
    }
    // An auth command always acts: a dry run or a confirmation flag here would be silently ignored.
    if (values['dry-run'] || values.yes) {
      throw new UsageError('--dry-run and --yes apply to operations, not to auth commands');
    }
    if (values.json && action !== 'status' && action !== 'profiles') {
      throw new UsageError('--json applies to arbol auth status and arbol auth profiles');
    }
    if (values['no-browser'] && action !== 'login' && action !== 'switch') {
      throw new UsageError('--no-browser applies to arbol auth login and arbol org use');
    }
    // Scripts read JSON; a person at a terminal reads sentences.
    const json = Boolean(values.json) || !process.stdout.isTTY;
    if (action === 'status' && positionals.length === 2 && process.env.ARBOL_API_KEY) {
      const apiKey = process.env.ARBOL_API_KEY.trim();
      const key = API_KEY.exec(apiKey);
      let checked: Awaited<ReturnType<typeof verifyOrganization>> | undefined;
      if (values.check) {
        if (!key) {
          throw new Error('ARBOL_API_KEY is set but is not an Arbol API key (arb_live_…)');
        }
        checked = await verifyOrganization(chosenApi(), apiKey);
      }
      const status = {
        credential: 'api-key',
        source: 'ARBOL_API_KEY',
        valid: Boolean(key),
        keyId: key?.[1] ?? null,
        ...(checked ? { organizationId: checked.id, organizationName: checked.name, verified: true } : {}),
      };
      if (json) {
        process.stdout.write(`${JSON.stringify(status)}\n`);
      } else if (checked) {
        process.stdout.write(`API key verified for ${checked.name} (${checked.id}).\n`);
      } else if (key) {
        process.stdout.write(`Using the API key in ARBOL_API_KEY (${key[1]}); it wins over every profile.\n`);
      } else {
        process.stdout.write('ARBOL_API_KEY is set but is not an Arbol API key (arb_live_…).\n');
      }
      return;
    }
    /** The profile login or api-key saves: the one named, else the default, else `default`. */
    const target = async (kind: Profile['kind']): Promise<{ name: string; existing: Profile | null }> => {
      const name = named ?? (await profiles.defaultName()) ?? 'default';
      const existing = await profiles.get(name);
      if (existing && existing.kind !== kind) {
        throw new UsageError(
          `Profile ${name} holds ${existing.kind === 'login' ? 'a login' : 'an API key'}; name another with --profile <name>`
        );
      }
      return { name, existing };
    };
    const saved = async (name: string) =>
      (await profiles.defaultName()) === name ? ` as profile ${name}, the default` : ` as profile ${name}`;
    switch (action) {
      case 'login': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth login [--profile <name>] [--no-browser]');
        }
        const { name, existing } = await target('login');
        const api = existing?.kind === 'login' ? existing.auth.api : chosenApi();
        if (process.env.ARBOL_API_URL && chosenApi() !== api) {
          throw new UsageError(
            `Profile ${name} is for ${api}, not ${chosenApi()}; name another with --profile <name>`
          );
        }
        // Sign-in as the API describes it: its authorization server, the CLI's client and the scopes.
        const auth = await discover(api);
        const here = credentialsFor(name, auth);
        const signed = await signIn(auth, {
          noBrowser: values['no-browser'],
          preflight: () => here.store.get(here.loginKey('keyring-preflight', 'any')),
        });
        // A profile named on purpose takes the login as it is. The default profile, signed in as someone
        // else or to another organization, is not changed without asking where this login goes.
        let destination = name;
        if (named === undefined && existing?.kind === 'login') {
          const before = credentialsFor(name, existing.auth);
          const current = await before.active().catch(() => null);
          if (
            current &&
            (current.subject !== signed.session.subject ||
              current.organizationId !== signed.session.organizationId)
          ) {
            const known = (await before.logins()).find(
              (entry) => entry.key === current.key && entry.organizationId === current.organizationId
            );
            let choice: Placement;
            try {
              choice = await placement(
                name,
                known ?? { ...current, organizationName: null },
                signed,
                profiles
              );
            } catch (error) {
              // The login is not kept: its refresh token is not left valid behind it.
              if (signed.session.refreshToken) {
                await revoke(auth, signed.session.refreshToken);
              }
              throw error;
            }
            if (choice.kind === 'new') {
              destination = choice.name;
            } else if (choice.kind === 'replace' && !(await forgetAll(before))) {
              process.stderr.write(
                `Profile ${name}'s previous login was removed, but its revocation could not be confirmed.\n`
              );
            }
          }
        }
        await keep(credentialsFor(destination, auth), signed);
        await profiles.save(destination, { kind: 'login', auth });
        process.stderr.write(
          destination === name
            ? `Saved${await saved(name)}.\n`
            : `Saved${await saved(destination)}; use it with --profile ${destination}, or by default after arbol auth use ${destination}.\n`
        );
        return;
      }
      case 'api-key': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth api-key [--profile <name>] < key-file');
        }
        const { name, existing } = await target('api-key');
        const api = process.env.ARBOL_API_URL || existing?.kind !== 'api-key' ? chosenApi() : existing.api;
        const key = (process.stdin.isTTY ? await hidden('Arbol API key: ') : await stdin(512)).trim();
        const parsed = API_KEY.exec(key);
        if (!parsed?.[1]) {
          throw new UsageError('That is not an Arbol API key (arb_live_…)');
        }
        const organization = await keyOrganization(api, key);
        await profiles.saveApiKey(name, key);
        await profiles.save(name, {
          kind: 'api-key',
          api,
          keyId: parsed[1],
          organizationId: organization?.id ?? null,
          organizationName: organization?.name ?? null,
        });
        process.stderr.write(
          `Saved API key ${parsed[1]}${organization ? ` of ${organization.name}` : ''}${await saved(name)}.\n`
        );
        return;
      }
      case 'profiles': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth profiles [--json]');
        }
        const rows = await Promise.all(
          (await profiles.list()).map(async ({ name, profile, isDefault }) => {
            if (profile.kind === 'api-key') {
              return {
                name,
                kind: profile.kind,
                default: isDefault,
                api: profile.api,
                keyId: profile.keyId,
                organizationId: profile.organizationId,
                organizationName: profile.organizationName,
              };
            }
            const credentials = credentialsFor(name, profile.auth);
            const active = await credentials.active().catch(() => null);
            const known = active
              ? (await credentials.logins()).find(
                  (entry) => entry.key === active.key && entry.organizationId === active.organizationId
                )
              : undefined;
            return {
              name,
              kind: profile.kind,
              default: isDefault,
              api: profile.auth.api,
              subject: active?.subject ?? null,
              organizationId: active?.organizationId ?? null,
              organizationName: known?.organizationName ?? null,
            };
          })
        );
        if (json) {
          process.stdout.write(`${JSON.stringify(rows)}\n`);
          return;
        }
        if (!rows.length) {
          process.stdout.write(
            'No profiles yet: run arbol auth login, or arbol auth api-key --profile <name> for an API key.\n'
          );
          return;
        }
        const width = Math.max(...rows.map((row) => row.name.length));
        for (const row of rows) {
          const organization =
            row.organizationName ??
            row.organizationId ??
            (row.kind === 'login' ? 'signed out' : 'unknown organization');
          const credential = row.kind === 'login' ? 'login  ' : 'api-key';
          process.stdout.write(
            `${row.default ? '*' : ' '} ${row.name.padEnd(width)}  ${credential}  ${organization}${row.api === chosenApi() ? '' : `  (${row.api})`}\n`
          );
        }
        return;
      }
      case 'use': {
        const [, , name, extra] = positionals;
        if (!name || extra) {
          throw new UsageError('Usage: arbol auth use <profile>');
        }
        await profiles.setDefault(validProfileName(name));
        process.stderr.write(`Commands now use profile ${name}.\n`);
        return;
      }
      case 'switch': {
        if (positionals.length > 3) {
          throw new UsageError('Usage: arbol org use [<name|org_…>] [--profile <name>] [--no-browser]');
        }
        const { name, profile } = await required();
        if (profile.kind !== 'login') {
          throw new UsageError(`Profile ${name} holds an API key, which belongs to one organization`);
        }
        await switchOrganization(credentialsFor(name, profile.auth), positionals[2], values['no-browser']);
        return;
      }
      case 'status': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth status [--profile <name>] [--organization org_…] [--check] [--json]');
        }
        const { name, profile } = await required();
        const api = apiOf(profile);
        if (values.check && process.env.ARBOL_API_URL && chosenApi() !== api) {
          throw new UsageError(`Profile ${name} is for ${api}, not ${chosenApi()} (ARBOL_API_URL)`);
        }
        if (profile.kind === 'api-key') {
          if (organization !== undefined) {
            throw new UsageError('--organization selects a saved user login and cannot be combined with an API key');
          }
          const checked = values.check
            ? await verifyOrganization(api, await profiles.apiKey(name), profile.organizationId)
            : undefined;
          const status = {
            credential: 'api-key',
            source: 'profile',
            profile: name,
            api: profile.api,
            keyId: profile.keyId,
            organizationId: checked?.id ?? profile.organizationId,
            organizationName: checked?.name ?? profile.organizationName,
            ...(checked ? { verified: true } : {}),
          };
          const label = status.organizationName
            ? ` of ${status.organizationName}${status.organizationId ? ` (${status.organizationId})` : ''}`
            : '';
          process.stdout.write(
            json
              ? `${JSON.stringify(status)}\n`
              : `Profile ${name}: API key ${profile.keyId}${label}.\n${checked ? 'The API verified this key.\n' : ''}`
          );
          return;
        }
        const credentials = credentialsFor(name, profile.auth);
        const active = await credentials.select(organization);
        const checked = values.check
          ? await verifyOrganization(api, await accessToken(credentials, active), active.organizationId)
          : undefined;
        const session = await credentials.session(active);
        const organizationName =
          checked?.name ??
          (await credentials.logins()).find(
            (known) => known.key === active.key && known.organizationId === active.organizationId
          )?.organizationName ??
          null;
        const status = {
          credential: 'login',
          profile: name,
          api: profile.auth.api,
          subject: active.subject,
          organizationId: active.organizationId,
          organizationName,
          expiresAt: new Date(session.expiresAt).toISOString(),
          requiresLogin: sessionRequiresLogin(session),
          ...(values.check ? { verified: true } : {}),
        };
        process.stdout.write(
          json
            ? `${JSON.stringify(status)}\n`
            : `Profile ${name}: signed in to ${organizationName ? `${organizationName} (${active.organizationId})` : active.organizationId} as ${active.subject}.\n${values.check ? 'The API verified this session.\n' : ''}${
                status.requiresLogin
                  ? `The session has ended: run arbol auth login --profile ${name}.\n`
                  : `The access token expires ${status.expiresAt}${session.refreshToken ? ' and renews by itself' : ''}.\n`
              }`
        );
        return;
      }
      case 'logout': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth logout [--profile <name>]');
        }
        const { name, profile } = await required();
        if (profile.kind === 'api-key') {
          await profiles.remove(name);
          process.stderr.write(
            `Forgot the API key of profile ${name}. The key itself works until it is revoked in Arbol Account.\n`
          );
          return;
        }
        const credentials = credentialsFor(name, profile.auth);
        try {
          await logout(credentials);
        } finally {
          // A profile with no organization left signed in is gone with its last session.
          if (!(await credentials.logins()).length) {
            await profiles.remove(name);
          }
        }
        return;
      }
      default: {
        throw new UsageError('Unknown auth command. Run arbol --help.');
      }
    }
  }
  if (!found) {
    throw new UsageError(
      `Unknown command: arbol ${positionals.join(' ')}\nServices: ${SERVICES.join(', ')}. Run arbol --help.`
    );
  }
  if (values['no-browser']) {
    throw new UsageError('--no-browser applies to arbol auth login and arbol org use');
  }
  if (values.json) {
    throw new UsageError('--json applies to arbol auth status; operations always print JSON');
  }
  const { command } = found;
  const rest = positionals.slice(found.name.split(' ').length);
  if (rest.length !== (command.pathField ? 1 : 0)) {
    throw new UsageError(`Usage: ${usage(found.name, command)}`);
  }
  // Before anything reads stdin: an API key read as JSON would be echoed in the parse error.
  if (values['api-key-stdin'] && values.input === '-') {
    throw new UsageError('API key and JSON input cannot share stdin; use --input file');
  }
  let input: Record<string, unknown>;
  try {
    input = values.input ? JSON.parse(await readInput(values.input)) : {};
  } catch {
    // JSON parser messages can quote a credential from a malformed enrollment body.
    throw new UsageError('--input must contain a readable JSON object');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new UsageError('--input must hold one JSON object');
  }
  for (const field of command.fields) {
    const value = (values as Record<string, unknown>)[field.flag];
    if (typeof value === 'string') {
      input[field.name] = flagValue(field, value);
    }
  }
  if (command.pathField) {
    const [id] = rest;
    input[command.pathField] = id;
  }
  const ajv = new Ajv2020({ strict: false, allErrors: true, coerceTypes: false, removeAdditional: false });
  addFormats(ajv);
  const validate = ajv.compile({ ...command.inputSchema, components: { schemas: schemaComponents } });
  if (!validate(input)) {
    // A union's branches each report; the same sentence once is enough.
    const reasons = [
      ...new Set((validate.errors ?? []).map((error) => `${error.instancePath || 'input'} ${error.message}`)),
    ];
    throw new UsageError(
      `Invalid input: ${reasons.slice(0, 5).join('; ')}${reasons.length > 5 ? '; …' : ''}`
    );
  }
  const accountOperator = isAccountOperator(command.operation);
  const name = command.operation;
  const staffOperation = name === GRANT_HOME_SUPERADMINISTRATOR || name === RETIRE_ORGANIZATION;
  if (command.operation === RETIRE_ORGANIZATION && organization && organization !== input.organizationId) {
    throw new UsageError('The selected organization must match the organization being retired.');
  }
  const operator = accountOperator || staffOperation;
  if (values['dry-run']) {
    // What would be sent, before any credential is read: nothing leaves this machine.
    const chosen = machine ? null : await selected();
    const api = chosen ? apiOf(chosen.profile) : chosenApi();
    const target = await previewOrganization(command.operation === RETIRE_ORGANIZATION ? String(input.organizationId) : organization, machine, chosen, credentialsFor);
    let request;
    if (staffOperation) {
      request = staffRequest(api, name, input);
    } else if (accountOperator) {
      request = accountOperatorRequest(api, command.operation, input);
    } else {
      request = await dryRun(api, command.operation, input);
    }
    process.stdout.write(`${JSON.stringify({ ...request, organization: target }, null, 2)}\n`);
    return;
  }
  const confirmation = values.yes ? undefined : command.confirmation;
  if (confirmation && !(process.stdin.isTTY && process.stderr.isTTY)) {
    throw new UsageError(`${confirmation}\nPass --yes to confirm it.`);
  }
  let token: string;
  let api: string;
  if (operator && machine) throw new UsageError('This operation requires a staff user login');
  if (machine) {
    if (confirmation) {
      await confirm(`${confirmation}\nOrganization: assigned to the API key`);
    }
    if (values['api-key-stdin'] && process.env.ARBOL_API_KEY) {
      throw new UsageError('Provide one API key source');
    }
    const piped = values['api-key-stdin'] ? await stdin(512) : undefined;
    const key = (piped ?? process.env.ARBOL_API_KEY ?? '').trim();
    if (!API_KEY.test(key)) {
      throw new Error('Provide a valid Arbol API key (arb_live_…) through ARBOL_API_KEY or --api-key-stdin');
    }
    token = key;
    api = chosenApi();
  } else {
    const { name, profile } = await required();
    if (operator && profile.kind !== 'login')
      throw new UsageError('This operation requires a staff user login');
    api = apiOf(profile);
    if (process.env.ARBOL_API_URL && chosenApi() !== api) {
      throw new UsageError(`Profile ${name} is for ${api}, not ${chosenApi()} (ARBOL_API_URL)`);
    }
    if (profile.kind === 'login') {
      const credentials = credentialsFor(name, profile.auth);
      const target = command.operation === RETIRE_ORGANIZATION ? String(input.organizationId) : organization;
      const login = await credentials.select(target);
      if (confirmation) {
        await confirm(`${confirmation}\nOrganization: ${login.organizationId}`);
      }
      token = await accessToken(credentials, login);
    } else {
      if (organization !== undefined) {
        throw new UsageError('--organization selects a saved user login and cannot be combined with an API key');
      }
      if (confirmation) {
        await confirm(`${confirmation}\nOrganization: ${profile.organizationId ?? 'assigned to the API key'}`);
      }
      token = await profiles.apiKey(name);
    }
  }
  let data: unknown;
  try {
    // The exact schema above validates this dynamic boundary; the SDK itself is statically typed.
    if (staffOperation) {
      data = await callStaffOperation(api, token, name, input);
    } else if (accountOperator) {
      data = await callAccountOperator(api, token, command.operation, input);
    } else {
      data = await call(createClient({ baseUrl: api, token }), command.operation, input);
    }
  } catch (error) {
    // A write that got no answer may still have happened.
    if (!(error instanceof ApiError) && !(error instanceof OperatorRefusal) && command.effect !== 'read') {
      throw new Error(
        `${error instanceof Error ? error.message : 'The request failed'} (the outcome is unknown; check before repeating it)`,
        { cause: error }
      );
    }
    throw error;
  }
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  // A write's answer may go to a file; say on the terminal that it happened, so it is not repeated.
  if (command.effect === 'write') {
    process.stderr.write(`Done: ${command.operation}.\n`);
  }
}

/** What `arbol connections …` reads of the command line. */
interface ConnectionFlags {
  arguments: string | undefined;
  dryRun: boolean | undefined;
  help: boolean | undefined;
  input: string | undefined;
  json: boolean | undefined;
  noBrowser: boolean | undefined;
  organization: string | undefined;
}

/** How a command finds its profile and its login, as `main` resolves them. */
interface ProfileAccess {
  machine: boolean;
  selected: () => Promise<{ name: string; profile: Profile } | null>;
  required: () => Promise<{ name: string; profile: Profile }>;
  credentialsFor: (name: string, auth: AuthConfig) => Credentials;
}

const PERSON_ONLY = "Organization servers require a person's login (arbol auth login)";

const CONNECTIONS_USAGE = `Usage:
  arbol connections tools list <connectionId>
  arbol connections tools run <connectionId> <tool> [--arguments <json> | --input <file|->]
Run arbol connections --help.`;

/** A tool's arguments: inline, from a file or stdin, or none; always one JSON object. */
async function toolArguments(flags: ConnectionFlags): Promise<Record<string, unknown>> {
  const text = flags.arguments ?? (flags.input === undefined ? '{}' : await readInput(flags.input));
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // A parser's message can quote the input, and a tool's arguments can carry a patient's data.
    throw new UsageError('The arguments must be one JSON object');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new UsageError('The arguments must be one JSON object');
  }
  return value as Record<string, unknown>;
}

/**
 * `arbol connections tools list|run`: an organization's own servers, through the API's own routes
 * (`./connections`), with the profile's login. An API key, given to the command or saved in the
 * profile, is refused here before anything is sent, since the API refuses it on these routes.
 */
async function connectionCommand(
  positionals: string[],
  flags: ConnectionFlags,
  access: ProfileAccess
): Promise<void> {
  const [, resource, verb, connectionId, tool, ...extra] = positionals;
  if (flags.help || resource === undefined) {
    process.stdout.write(CONNECTIONS_HELP);
    return;
  }
  const list = verb === 'list' && tool === undefined;
  const run = verb === 'run' && tool !== undefined && extra.length === 0;
  if (resource !== 'tools' || connectionId === undefined || !(list || run)) {
    throw new UsageError(CONNECTIONS_USAGE);
  }
  if (!validSegment(connectionId) || (tool !== undefined && !validSegment(tool))) {
    throw new UsageError('A connection id and a tool name are one path segment each: no spaces, /, \\, ? or #');
  }
  if (flags.json) {
    throw new UsageError('--json applies to arbol auth status; these commands always print JSON');
  }
  if (flags.noBrowser) {
    throw new UsageError('--no-browser applies to arbol auth login and arbol org use');
  }
  if (access.machine) {
    throw new UsageError(`${PERSON_ONLY}. Remove the machine credential from this command.`);
  }
  if (list && (flags.arguments !== undefined || flags.input !== undefined)) {
    throw new UsageError('arbol connections tools list takes no arguments');
  }
  if (flags.arguments !== undefined && flags.input !== undefined) {
    throw new UsageError('Give the arguments once: --arguments or --input');
  }
  const args = run ? await toolArguments(flags) : {};
  if (flags.dryRun) {
    // What would be sent, before any credential is read: nothing leaves this machine.
    const chosen = await access.selected();
    const api = chosen ? apiOf(chosen.profile) : chosenApi();
    const target = await previewOrganization(flags.organization, false, chosen, access.credentialsFor);
    const request =
      tool === undefined ? toolsListRequest(api, connectionId) : toolRunRequest(api, connectionId, tool, args);
    process.stdout.write(`${JSON.stringify({ ...request, organization: target }, null, 2)}\n`);
    return;
  }
  const { name, profile } = await access.required();
  if (profile.kind !== 'login') {
    throw new UsageError(`Profile ${name} holds an API key. ${PERSON_ONLY}`);
  }
  const { api } = profile.auth;
  if (process.env.ARBOL_API_URL && chosenApi() !== api) {
    throw new UsageError(`Profile ${name} is for ${api}, not ${chosenApi()} (ARBOL_API_URL)`);
  }
  const credentials = access.credentialsFor(name, profile.auth);
  const login = await credentials.select(flags.organization);
  const token = await accessToken(credentials, login);
  if (tool === undefined) {
    const tools = await listConnectionTools(api, token, connectionId);
    process.stdout.write(`${JSON.stringify(tools, null, 2)}\n`);
    return;
  }
  const { data, requestId } = await runConnectionTool(api, token, connectionId, tool, args);
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  // The server's own refusal is its answer, printed above; a script still sees that it refused.
  if (data && typeof data === 'object' && (data as { isError?: unknown }).isError === true) {
    throw new ConnectionRefusal('TOOL_REFUSED', 'The server refused this call; its answer is above', requestId);
  }
}

type Client = ReturnType<typeof createClient>;

/**
 * One public operation through the SDK property path Forge generated, answering the envelope's data.
 * The public namespace nueva-eps is the SDK's nuevaEps property.
 */
async function call(client: Client, name: string, input: Record<string, unknown>): Promise<unknown> {
  const method = SDK_PATHS.get(name)?.reduce<unknown>(
    (node, key) => (node as Record<string, unknown> | undefined)?.[key],
    client
  );
  if (typeof method !== 'function') {
    throw new Error(`${name} is not an operation of @arbol-ai/sdk; update the CLI`);
  }
  const answer = (await method(input)) as { data?: unknown } | undefined;
  return answer?.data;
}

/** The request the SDK would send, caught before it leaves this machine. */
class Unsent extends Error {
  constructor(readonly request: { method: string; url: string; body?: unknown }) {
    super('dry run');
  }
}

/** The API a profile calls. */
function apiOf(profile: Profile): string {
  return profile.kind === 'login' ? profile.auth.api : profile.api;
}

async function previewOrganization(
  organization: string | undefined,
  machine: boolean,
  chosen: Awaited<ReturnType<ProfileAccess['selected']>>,
  credentialsFor: ProfileAccess['credentialsFor']
) {
  if (machine) {
    return { id: null, source: 'api-key' };
  }
  if (chosen?.profile.kind === 'api-key') {
    if (organization !== undefined) {
      throw new UsageError('--organization selects a saved user login and cannot be combined with an API key');
    }
    return { id: chosen.profile.organizationId, source: 'api-key' };
  }
  if (organization !== undefined) {
    return { id: organization, source: 'argument' };
  }
  const login = chosen
    ? await credentialsFor(chosen.name, chosen.profile.auth).active({ createDirectory: false }).catch(() => null)
    : null;
  return { id: login?.organizationId ?? null, source: login ? 'saved-login' : 'unavailable' };
}

/** The request an operation would send: its method, URL and body, as the SDK builds them. */
async function dryRun(api: string, name: string, input: Record<string, unknown>) {
  const capture = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    throw new Unsent({
      method: init?.method ?? 'GET',
      url: String(url),
      ...(body === undefined ? {} : { body }),
    });
  };
  // The token is never sent: the request stops at `capture`.
  const client = createClient({ baseUrl: api, token: 'dry-run', fetch: capture as typeof fetch });
  try {
    await call(client, name, input);
  } catch (error) {
    if (error instanceof Unsent) {
      return { operation: name, ...error.request };
    }
    throw error;
  }
  throw new Error(`${name} sent no request`);
}

/** A deletion goes ahead only when the person types yes; a script passes --yes instead. */
async function confirm(sentence: string): Promise<void> {
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await prompt.question(`${sentence}\nType yes to continue: `);
    if (answer.trim().toLowerCase() !== 'yes') {
      throw new UsageError('Cancelled; nothing was sent.');
    }
  } finally {
    prompt.close();
  }
}

async function verifyOrganization(api: string, token: string, expectedId?: string | null) {
  const { data } = await createClient({ baseUrl: api, token }).account.organization.get({});
  if (!data?.id || (expectedId && data.id !== expectedId)) {
    throw new Error('The API did not confirm the organization of the selected credential');
  }
  return { id: data.id, name: data.name };
}

/** A profile name from an organization's name, unused: `Somos Salud IPS` is `somos-salud-ips`. */
export function suggestedName(organizationName: string | null, taken: readonly string[]): string {
  const base =
    folded(organizationName ?? '')
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/^-+|-+$/g, '')
      .slice(0, 28)
      .replace(/-+$/, '') || 'profile';
  let name = base;
  for (let next = 2; taken.includes(name); next++) {
    name = `${base}-${next}`;
  }
  return name;
}

type Placement = { kind: 'new'; name: string } | { kind: 'replace' } | { kind: 'add' };

/**
 * Where a login that is not the profile's goes, asked at a terminal: a profile of its own, in place
 * of the profile's, or beside it (arbol auth switch moves between them). A script must name the
 * profile instead, and nothing is saved.
 */
async function placement(
  profile: string,
  current: { subject: string; organizationId: string; organizationName: string | null },
  signed: SignedIn,
  profiles: Profiles
): Promise<Placement> {
  const describe = (subject: string, organizationId: string, name: string | null) =>
    `${name ? `${name} (${organizationId})` : organizationId} as ${subject}`;
  const now = describe(signed.session.subject, signed.session.organizationId, signed.organizationName);
  const before = describe(current.subject, current.organizationId, current.organizationName);
  if (!(process.stdin.isTTY && process.stderr.isTTY)) {
    throw new UsageError(
      `You signed in to ${now}, but profile ${profile} is ${before}. Nothing was saved: run arbol auth login --profile <name> to keep both, or arbol auth logout first to replace it.`
    );
  }
  const taken = (await profiles.list()).map(({ name }) => name);
  const suggestion = suggestedName(signed.organizationName, taken);
  process.stderr.write(
    `You signed in to ${now}.\nProfile ${profile} is ${before}.\n  1. Save it as a new profile (${suggestion})\n  2. Replace profile ${profile} with it\n  3. Add it to profile ${profile}; arbol auth switch moves between them\n`
  );
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = (await prompt.question('Choose 1, 2 or 3 [1]: ')).trim() || '1';
    if (answer === '2') {
      return { kind: 'replace' };
    }
    if (answer === '3') {
      return { kind: 'add' };
    }
    if (answer !== '1') {
      throw new UsageError('Choose 1, 2 or 3; nothing was saved.');
    }
    const name = (await prompt.question(`Profile name [${suggestion}]: `)).trim() || suggestion;
    validProfileName(name);
    if (taken.includes(name)) {
      throw new UsageError(
        `Profile ${name} exists; nothing was saved. Run arbol auth login --profile ${name} to sign it in.`
      );
    }
    return { kind: 'new', name };
  } finally {
    prompt.close();
  }
}

/**
 * The organization an API key belongs to, which also proves the API accepts it before it is saved. A
 * key restricted to other operations may not read its organization: it is saved without one.
 */
async function keyOrganization(api: string, key: string): Promise<{ id: string; name: string } | null> {
  try {
    const { data } = await createClient({ baseUrl: api, token: key }).account.organization.get({});
    return { id: data.id, name: data.name };
  } catch (error) {
    if (!(error instanceof ApiError)) {
      throw new Error(`Could not reach ${api} to check the key; nothing was saved`, { cause: error });
    }
    if (error.status === 401) {
      throw new Error('The API refused this key; nothing was saved', { cause: error });
    }
    return null;
  }
}

/** A line typed without being shown, for a secret at a terminal. */
async function hidden(question: string): Promise<string> {
  const input = process.stdin;
  process.stderr.write(question);
  input.setRawMode(true);
  input.resume();
  input.setEncoding('utf-8');
  try {
    return await new Promise<string>((resolve, reject) => {
      let value = '';
      input.on('data', function read(chunk: string) {
        for (const character of chunk) {
          if (character === '\r' || character === '\n') {
            input.off('data', read);
            resolve(value);
            return;
          }
          if (character === '\u0003') {
            input.off('data', read);
            reject(new UsageError('Cancelled; nothing was saved.'));
            return;
          }
          value = character === '\u007f' || character === '\b' ? value.slice(0, -1) : value + character;
        }
      });
    });
  } finally {
    input.setRawMode(false);
    input.pause();
    process.stderr.write('\n');
  }
}

/** One organization the signed-in person belongs to, as Account lists them for its own switcher. */
interface Membership {
  id: string;
  name: string;
  /** The organization of the session in use. */
  current: boolean;
}

async function memberships(credentials: Credentials): Promise<Membership[]> {
  const approved = await approvedMemberships(credentials);
  if (approved) return approved;
  const client = createClient({ baseUrl: credentials.config.api, token: await accessToken(credentials) });
  const organizations: Membership[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const { data } = await client.account.organizations.list({ limit: 100, cursor });
    organizations.push(...data.data);
    if (!data.pageInfo.hasNextPage) {
      return organizations;
    }
    const next = data.pageInfo.nextCursor;
    if (!next || cursors.has(next)) {
      throw new Error('Organization discovery returned an invalid cursor');
    }
    cursors.add(next);
    cursor = next;
  }
}

/** Lowercase, without accents, to match an organization's name the way a person types it. */
function folded(value: string): string {
  return value
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** The one organization a query names: its id, its name, or a part of its name no other has. */
function matchOrganization(organizations: Membership[], query: string): Membership {
  const wanted = folded(query);
  const exact = organizations.filter(
    (organization) => organization.id === query || folded(organization.name) === wanted
  );
  const matches =
    exact.length > 0
      ? exact
      : organizations.filter((organization) => folded(organization.name).includes(wanted));
  const [only] = matches;
  if (matches.length === 1 && only) {
    return only;
  }
  if (matches.length > 1) {
    throw new Error(
      `"${query}" names several organizations (${matches.map((organization) => organization.name).join(', ')})`
    );
  }
  throw new Error(`You belong to no organization named "${query}"; run arbol org list to see yours`);
}

/**
 * `arbol auth switch`: the person's organizations, the one in use marked. A session already saved
 * is used at once; any other is signed in to again, and single sign-on asks for no
 * password again.
 */
async function switchOrganization(
  credentials: Credentials,
  query: string | undefined,
  noBrowser: boolean | undefined
): Promise<void> {
  const active = await credentials.active();
  if (!query && (await credentials.session(active)).organizationGrant) {
    const approved = (await approvedMemberships(credentials)) ?? [];
    if (!approved.length) throw new Error('This login has no current authorized organizations.');
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
      throw new UsageError(
        'Choose an organization with arbol org use <name|id>. Run arbol org list to see yours.'
      );
    }
    const prompt = createInterface({ input: process.stdin, output: process.stderr });
    try {
      for (const [index, org] of approved.entries())
        process.stderr.write(`${index + 1}. ${org.name} (${org.id})\n`);
      const answer = (await prompt.question('Organization number, name or ID: ')).trim();
      const choice = /^\d+$/.test(answer) ? approved[Number(answer) - 1] : undefined;
      if (!answer || (/^\d+$/.test(answer) && !choice)) throw new UsageError('Choose a listed organization.');
      query = choice?.id ?? matchOrganization(approved, answer).id;
    } finally {
      prompt.close();
    }
  }
  let organizationId = query;
  if (query && !/^org_[A-Za-z0-9]+$/.test(query)) {
    const organizations = await memberships(credentials);
    organizationId = matchOrganization(organizations, query).id;
  }
  if (organizationId) {
    const saved = await credentials.savedOrganization(active, organizationId);
    if (saved) {
      if (saved.organizationGrant) {
        await accessToken(credentials, saved);
      }
      try {
        await credentials.use(saved);
        const label = saved.organizationName ? `${saved.organizationName} (${organizationId})` : organizationId;
        process.stderr.write(`Using ${label}.\n`);
        return;
      } catch {
        // An expired or missing session needs a new grant from the issuer.
      }
    }
  }
  await login(credentials, { noBrowser, organizationId, expectedSubject: active.subject });
}

/** The JSON input: stdin for `-`, otherwise a bounded file. */
async function readInput(source: string): Promise<string> {
  if (source === '-') {
    return await stdin(16 * 1024 * 1024);
  }
  const bytes = await boundedFile(source);
  return bytes.toString('utf-8');
}

/** A failure as the person reads it: the code, whether a write's outcome is unknown, the request. */
function describeFailure(error: unknown): string {
  if (error instanceof ApiError) {
    // The API's failure envelope: `{ success: false, error: { code, message }, metadata: { requestId } }`.
    const body = (error.details ?? {}) as {
      error?: { code?: unknown; message?: unknown };
      metadata?: { requestId?: unknown };
    };
    const code = typeof body.error?.code === 'string' ? body.error.code : `HTTP_${error.status}`;
    const message = typeof body.error?.message === 'string' ? body.error.message : error.message;
    const request =
      typeof body.metadata?.requestId === 'string' ? ` [request ${body.metadata.requestId}]` : '';
    return `${code}: ${message}${request}`;
  }
  return error instanceof Error ? error.message : 'Arbol command failed';
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`arbol: ${describeFailure(error)}\n`);
    process.exitCode = error instanceof UsageError ? 2 : 1;
  }
}
