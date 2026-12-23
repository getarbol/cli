#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { ApiError, createClient } from '@arbol-ai/sdk';
import addFormats from 'ajv-formats';
import Ajv2020 from 'ajv/dist/2020.js';

import { chosenApi, chosenSignIn, ORGANIZATION_ID } from './config';
import type { AuthConfig } from './config';
import { Credentials, sessionRequiresLogin, type Login, type Session } from './credentials';
import { discover } from './discovery';
import { commands, schemaComponents } from './generated/commands';
import generation from './generated/generation.json' with { type: 'json' };
import { resultSchemas } from './generated/result-schemas';
import { accessToken, endSession, forgetAll, keep, login, logout, signIn } from './oauth';
import { Profiles, validProfileName } from './profiles';
import type { Profile } from './profiles';
import type { KeyStore } from './storage';
import { installerFor, isNewer, latestVersion, runInstaller } from './update';

/** The package's version, set by the build (`scripts/build.ts`); a run from source is `dev`. */
declare const ARBOL_CLI_VERSION: string | undefined;
const VERSION = typeof ARBOL_CLI_VERSION === 'string' ? ARBOL_CLI_VERSION : 'dev';
/** The API release the commands were generated from. */
const RELEASE = generation.release;
/** Forge names the SDK properties; public operation names can contain hyphenated namespaces. */
const SDK_OPERATIONS = new Map<string, { sdkPath: readonly string[]; bareResponse: boolean }>(
  Object.values(commands).map((command) => [command.operation, command])
);

/** The services this release serves, as their commands spell them: one word each. */
const publicCommands = Object.entries(commands).filter(([, command]) => !command.hidden);
const SERVICES = [...new Set(publicCommands.map(([name]) => name.split(' ')[0]))].toSorted();
const commandLengths = [...new Set(Object.keys(commands).map((name) => name.split(' ').length))]
  .toSorted((left, right) => right - left);

const HELP = `Arbol CLI ${VERSION} (Arbol API ${RELEASE}): the Arbol platform from your terminal.

Usage
  arbol <command> [flags]

Auth
  auth login [--no-browser]       Sign in through WorkOS with a device code
  auth profiles [--json]          Your profiles; * marks the default
  auth use <profile>              Make a profile the default
  auth status [--check] [--json]  Show the WorkOS session and renew it with --check
  auth logout                     Sign out of all organizations in this profile

Organizations
  org list [--json]               List saved WorkOS organizations and mark the active one
  org use [<org_…>]               Change the default organization for this login profile
  auth switch [<org_…>]           Alias for org use

Operations
  <service> <operation>                           Run a service's operation
  integrations <provider> <operation>             Run a provider's operation

This CLI
  update [--check]                Install the latest arbol the way this one was installed

Services
  ${SERVICES.join(', ')}

Flags
  --profile <name>                The profile to use or save (default: ARBOL_PROFILE, then the default)
  --organization <org_…>          Use a saved organization for just this command
  --api-key-stdin                 Read one WorkOS user or organization API key from a pipe
  --input <file|->                JSON input (- reads stdin); flags override its fields
  --json                          Print one JSON result or a structured error
  --non-interactive               Disable terminal prompts
  --dry-run                       Show the request without sending it
  -y, --yes                       Confirm a consequential operation without asking
  -h, --help                      Help for any command
  -v, --version                   Print the version

Examples
  arbol auth login
  arbol update
  arbol help search "list agents"
  arbol raiz list-agents --help --json
  arbol org list
  arbol org use org_example
  arbol agenda list-appointments --limit 25
  arbol integrations adres lookup-affiliation --help

Use ARBOL_WORKOS_API_KEY or --api-key-stdin for one organization. Keys are never saved.
OAuth commands use --profile, then ARBOL_PROFILE, then the default profile.
Commands go to ARBOL_API_URL (default https://uva.getarbol.com). Each name is the operation's id in
its OpenAPI (https://uva.getarbol.com/openapi.json): integrations.adres.lookupAffiliation is
arbol integrations adres lookup-affiliation. Successful calls print the service's answer; failures
print the problem's code and title. With --json, a failure also says when it can be repeated safely
(retryable) and how long to wait first (retryAfterSeconds).
The CLI discovers its WorkOS application at ARBOL_SIGN_IN_URL (default https://uva.getarbol.com).
A person approves each new session in a browser. Sessions are sealed on this machine.
More at https://github.com/getarbol/project-arbol-cli
`;

/** A mistake in how the command was typed: exit code 2, as POSIX tools do. */
type FailureDetails = {
  status?: 'error' | 'action_required';
  exitCode?: number;
  userActionRequired?: boolean;
  data?: Record<string, unknown>;
  requestId?: string;
  retryable?: boolean;
  next?: { command: string; argv: string[]; when?: string }[];
};

class CliError extends Error {
  constructor(readonly reason: string, message: string, readonly details: FailureDetails = {}) {
    super(message);
  }
}

class UsageError extends CliError {
  override name = 'UsageError';

  constructor(message: string, reason = 'invalid_arguments', details: FailureDetails = {}) {
    super(reason, message, { exitCode: 2, ...details });
  }
}

type Command = (typeof commands)[keyof typeof commands];
type Field = Command['fields'][number] & { choices?: readonly unknown[]; default?: unknown };
const commandsByName = new Map<string, Command>(Object.entries(commands));
const BUILTIN_HELP: Readonly<Record<string, readonly [summary: string, argumentsAndOptions: string]>> = {
  'auth login': ['Sign in through WorkOS with a device code', '[--profile <NAME>] [--no-browser]'],
  update: ['Install the latest release of arbol the way this one was installed', '[--check] [--json]'],
  'auth profiles': ['List saved profiles and mark the default', '[--json]'],
  'auth use': ['Make a profile the default', '<PROFILE> [--json]'],
  'auth status': ['Show the WorkOS session and renew it with --check', '[--profile <NAME>] [--organization <ID>] [--check] [--json]'],
  'auth logout': ['Sign out of all organizations in this profile', '[--profile <NAME>] [--json]'],
  'org list': ['List saved WorkOS organizations and mark the active one', '[--profile <NAME>] [--json]'],
  'org use': ['Change the default organization of a login profile', '[<ORG_ID>] [--profile <NAME>] [--no-browser] [--json]'],
  'help search': ['Search for commands by name, description and options', '<QUERY> [--json]'],
};
const textResult = { type: 'string' };
const objectResult = (properties: Record<string, object>, required = Object.keys(properties)) =>
  ({ type: 'object', properties, required });
const builtinResults: Record<string, object> = {
  update: objectResult({ current: textResult, latest: textResult, outcome: { enum: ['current', 'available', 'updated'] } }),
  'auth use': objectResult({ profile: textResult, outcome: { const: 'selected' } }),
  'auth logout': objectResult({ profile: textResult, outcome: { const: 'signed_out' } }),
  'org list': { type: 'array', items: objectResult({ id: textResult, current: { type: 'boolean' } }) },
  'org use': objectResult({ organizationId: textResult, outcome: { const: 'selected' } }),
};
const GLOBAL = {
  check: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  json: { type: 'boolean' },
  'non-interactive': { type: 'boolean' },
  yes: { type: 'boolean', short: 'y' },
  'dry-run': { type: 'boolean' },
  'api-key-stdin': { type: 'boolean' },
  'no-browser': { type: 'boolean' },
  input: { type: 'string' },
  organization: { type: 'string' },
  profile: { type: 'string' },
} as const;

function routingArgs(argv: string[]) {
  return parseArgs({ args: argv, allowPositionals: true, strict: false, options: {
    ...GLOBAL, all: { type: 'boolean' },
  } });
}

function writeJson(result: unknown, explicit = false, indent = 2): void {
  let spacing: number | undefined = indent;
  if (explicit) spacing = process.stdout.isTTY ? 2 : undefined;
  process.stdout.write(`${JSON.stringify(result ?? null, null, spacing)}\n`);
}

function mayPrompt(values: { json?: boolean; 'non-interactive'?: boolean; input?: string }) {
  return Boolean(process.stdin.isTTY && process.stderr.isTTY && !values.json &&
    !values['non-interactive'] && !process.env.CI && !process.env.CODEX_CI &&
    !process.env.CODEX_THREAD_ID && !process.env.CLAUDECODE &&
    values.input !== '-');
}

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
  for (const length of commandLengths) {
    const name = words.slice(0, length).join(' ');
    const command = words.length >= length ? commandsByName.get(name) : undefined;
    if (command) return { name, command };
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
    ...(!command.authorization.allowUserSession ? ['', 'Requires a WorkOS organization key.'] : []),
    ...(!command.authorization.allowApiKey ? ['', 'Requires a personal WorkOS session.'] : []),
    ...(fields.length ? ['', `Flags\n${fields.map(flagHelp).join('\n')}`] : []),
    '',
    `Example\n  ${example}`,
    ...(command.confirmation
      ? ['', 'Confirmation is required. Use --yes to confirm in a script.']
      : []),
    '',
    `It calls ${command.operation}${command.effect === 'read' ? '' : ` (${command.effect})`}. --dry-run shows the request without sending it.`,
    '',
  ].join('\n');
}

const helpPaths = [...Object.keys(BUILTIN_HELP), ...publicCommands.map(([name]) => name)].toSorted();

function helpChildren(path: string) {
  const prefix = path ? `${path} ` : '';
  const names = helpPaths.filter((name) => name.startsWith(prefix))
    .map((name) => name.slice(prefix.length).split(' ')[0]);
  return [...new Set(names)].map((name) => {
    const fullPath = `${prefix}${name}`;
    const summary = BUILTIN_HELP[fullPath]?.[0] ?? commandsByName.get(fullPath)?.title ?? `Commands for ${name}`;
    return { path: fullPath.split(' '), summary };
  });
}

function helpOptions(command?: Command, syntax = '') {
  const globals = Object.entries(GLOBAL).filter(([name]) =>
    ['help', 'version', 'json', 'non-interactive'].includes(name) ||
    syntax.includes(`--${name}`) ||
    (command && ['input', 'dry-run'].includes(name)) ||
    (command?.authorization.allowUserSession && ['profile', 'organization'].includes(name)) ||
    (command?.authorization.allowApiKey && name === 'api-key-stdin') ||
    (name === 'yes' && command && command.confirmation)
  );
  return [
    ...globals.map(([name, option]) => ({ name: `--${name}`, type: option.type, short: 'short' in option ? `-${option.short}` : null })),
    ...(command?.fields ?? []).map((field: Field) => ({
      name: `--${field.flag}`, type: field.kind, description: field.description, required: field.required,
      valueHint: field.kind.toUpperCase(), default: field.default, acceptedValues: field.choices,
    })),
  ].toSorted((left, right) => left.name.localeCompare(right.name));
}

function helpMetadata(path: string, command?: Command) {
  const syntax = BUILTIN_HELP[path]?.[1] ?? '';
  const argumentsText = syntax.split(/(?:^| )\[--/, 1)[0].trim();
  return {
    path: path ? path.split(' ') : [],
    summary: command?.title ?? BUILTIN_HELP[path]?.[0] ?? (path ? `Commands for ${path}` : 'Use the Arbol platform from your terminal'),
    description: command?.description || undefined,
    subcommands: command || Object.hasOwn(BUILTIN_HELP, path) ? [] : helpChildren(path),
    arguments: command?.pathField ? [{ name: command.pathField, required: true }]
      : [...argumentsText.matchAll(/(\[)?<([A-Z_|-]+)>/g)].map((match) => ({ name: match[2], required: !match[1] })),
    options: helpOptions(command, syntax),
    authorization: command?.authorization,
    lifecycle: null,
    resultSchema: command ? resultSchemas[command.operation] ?? null : builtinResults[path] ?? null,
  };
}

/** Keep every result reference resolvable with the command help, without copying unused schemas. */
function helpDocument(paths: string[], all = false) {
  const documents = paths.map((path) => helpMetadata(path, commandsByName.get(path)));
  const schemas: Record<string, unknown> = {};
  function collect(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    for (const [name, child] of Object.entries(value)) {
      if (name === '$ref' && typeof child === 'string' && child.startsWith('#/components/schemas/')) {
        const key = child.slice('#/components/schemas/'.length);
        if (!Object.hasOwn(schemas, key) && Object.hasOwn(schemaComponents, key)) {
          schemas[key] = schemaComponents[key as keyof typeof schemaComponents];
          collect(schemas[key]);
        }
      } else {
        collect(child);
      }
    }
  }
  for (const document of documents) collect(document.resultSchema);
  const data = all ? { commands: documents } : documents[0];
  return { ...data, ...(Object.keys(schemas).length ? { components: { schemas } } : {}) };
}

/** Help is resolved from local metadata before parsing required inputs or opening a profile. */
function showHelp(words: string[], json = false, exact = false): void {
  if (words[0] === 'auth' && words[1] === 'switch') words = ['org', 'use', ...words.slice(2)];
  const builtinPath = words.slice(0, 2).join(' ');
  const builtin = Object.hasOwn(BUILTIN_HELP, builtinPath) ? BUILTIN_HELP[builtinPath] : undefined;
  const found = findCommand(words);
  const path = builtin ? builtinPath : found?.name ?? words.join(' ');
  const children = helpChildren(path);
  if ((exact && path !== words.join(' ')) || (path && !builtin && !found && !children.length)) {
    throw new UsageError(`Unknown command: arbol ${words.join(' ')}\nRun arbol --help.`, 'unknown_command');
  }
  if (json) {
    writeJson(helpDocument([path]), true);
  } else if (builtin) {
    process.stdout.write(`${builtin[0]}\n\nUsage\n  arbol ${path} ${builtin[1]}\n`);
  } else if (found) {
    process.stdout.write(usage(found.name, found.command));
  } else if (!path) {
    process.stdout.write(HELP);
  } else {
    const listing = group(words);
    process.stdout.write(listing ?? children.map(({ path, summary }) => `  arbol ${path.join(' ')}  ${summary}\n`).join(''));
  }
}

function searchHelp(query: string, json: boolean): void {
  const terms = folded(query).match(/[\p{L}\p{N}]+/gu);
  if (!terms?.length) throw new UsageError('Use arbol help search <QUERY>.');
  const matches = helpPaths.flatMap((path) => {
    const command = commandsByName.get(path);
    const summary = command?.title ?? BUILTIN_HELP[path]?.[0] ?? '';
    const primary: string[] = folded(`${path} ${summary}`).match(/[\p{L}\p{N}]+/gu) ?? [];
    const flagNames = command?.fields.map((field) => field.flag).join(' ') ?? BUILTIN_HELP[path]?.[1] ?? '';
    const secondary = folded(`${command?.description ?? ''} ${flagNames}`).match(/[\p{L}\p{N}]+/gu) ?? [];
    const scores = terms.map((term) => {
      if (primary.includes(term)) return 3;
      if (primary.some((word) => word.startsWith(term))) return 2;
      return secondary.some((word) => word.startsWith(term)) ? 1 : 0;
    });
    if (scores.includes(0)) return [];
    const score = scores.reduce<number>((total, value) => total + value, 0);
    return [{ path: path.split(' '), summary, score }];
  }).toSorted((left, right) => right.score - left.score).slice(0, 10)
    .map(({ path, summary }) => ({ path, summary }));
  if (json) {
    writeJson({ commands: matches }, true);
    return;
  }
  if (!matches.length) {
    process.stdout.write(`No commands match ${JSON.stringify(query)}.\n`);
    return;
  }
  process.stdout.write(matches.map(({ path, summary }) => `  arbol ${path.join(' ')}  ${summary}\n`).join(''));
}

/** Every command under a prefix such as `agenda` or `agenda appointments`, or null when none is. */
function group(words: string[]): string | null {
  const prefix = `${words.join(' ')} `;
  const entries = publicCommands.filter(([name]) => name.startsWith(prefix));
  if (!words.length || !entries.length) {
    return null;
  }
  const usages = entries.map(([name, command]) => {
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
  if (argv.some((arg) => /^--(?:api-key(?:=|$)|api-key-stdin=)/.test(arg))) {
    throw new UsageError('Read a WorkOS API key from the environment or --api-key-stdin. Never pass a key as an argument.');
  }
  // A first, lenient pass finds the command wherever its flags are; the strict pass then knows its fields.
  const first = routingArgs(argv);
  const words = first.positionals;
  const json = first.values.json === true;
  if (words[0] === 'help') {
    if (first.values.all === true && words.length === 1) {
      if (!json) throw new UsageError('Use arbol help --all --json for the complete command catalog.');
      writeJson(helpDocument(helpPaths, true), true);
    } else if (words[1] === 'search') {
      if (first.values.help === true) showHelp(['help', 'search'], json);
      else searchHelp(words.slice(2).join(' '), json);
    } else {
      showHelp(words.slice(1), json, true);
    }
    return;
  }
  if (first.values.help === true) {
    showHelp(words, json);
    return;
  }
  if (first.values.version === true) {
    if (json) writeJson({ version: VERSION }, true);
    else process.stdout.write(`arbol ${VERSION} (Arbol API ${RELEASE})\n`);
    return;
  }
  const builtin = ['auth', 'org', 'update'].includes(words[0] ?? '');
  const found = builtin ? null : findCommand(words);
  const fieldOptions = Object.fromEntries(
    (found?.command.fields ?? []).map((field) => [field.flag, { type: 'string' as const }])
  );
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: { ...GLOBAL, ...fieldOptions },
    });
  } catch (error) {
    const unknown = error instanceof Error && 'code' in error && error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION';
    throw new UsageError(`${error instanceof Error ? error.message : String(error)}\nRun arbol --help.`,
      unknown ? 'unknown_option' : 'invalid_arguments');
  }
  const { values } = parsed;
  const positionals = parsed.positionals;
  const pipedKey = values['api-key-stdin'] === true;
  const environmentKey = process.env.ARBOL_WORKOS_API_KEY;
  const useKey = Boolean(found) && (pipedKey || environmentKey !== undefined);
  if (pipedKey && !found) throw new UsageError('--api-key-stdin applies to API operations only');
  if (pipedKey && environmentKey !== undefined) throw new UsageError('Supply one WorkOS API key source');
  if (pipedKey && values.input === '-') throw new UsageError('Use --input <file> when reading a key from stdin');
  if (useKey && (values.organization !== undefined || values.profile !== undefined || process.env.ARBOL_PROFILE !== undefined)) {
    throw new UsageError('A WorkOS API key already selects its organization. Remove the profile and organization options.');
  }
  const interactive = !pipedKey && mayPrompt(values);
  const listing = found ? null : group(positionals);
  if (listing) {
    if (json) showHelp(positionals, true);
    else process.stdout.write(listing);
    return;
  }
  if (
    !positionals.length ||
    ((positionals[0] === 'auth' || positionals[0] === 'org') && positionals.length === 1)
  ) {
    showHelp(positionals, json);
    return;
  }
  if (positionals[0] === 'update') {
    const extra =
      values.input || values['dry-run'] || values.yes || values['no-browser'];
    if (positionals.length !== 1 || extra || values.profile || values.organization) {
      throw new UsageError('Usage: arbol update [--check] [--json]');
    }
    await update({ check: values.check === true, json });
    return;
  }
  const profiles = new Profiles({ root });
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
      throw new CliError('login_required',
        'Run arbol auth login to sign in through WorkOS.',
        { status: 'action_required', userActionRequired: true,
          next: [{ command: 'arbol auth login', argv: ['arbol', 'auth', 'login'] }] });
    }
    return chosen;
  };
  const { organization } = values;
  const authStatus = positionals[0] === 'auth' && positionals[1] === 'status';
  if (values.check && !authStatus) {
    throw new UsageError('--check applies to arbol auth status');
  }
  if (organization !== undefined && !ORGANIZATION_ID.test(organization)) {
    throw new UsageError('--organization requires an exact organization id');
  }
  if (organization !== undefined && !authStatus && !found) {
    throw new UsageError('--organization applies to operations and auth status; use org use to change the default');
  }
  if (positionals[0] === 'org' && positionals[1] !== 'use') {
    if (
      positionals[1] !== 'list' ||
      positionals.length !== 2 ||
      values.input ||
      values['dry-run'] ||
      values.yes ||
      values['no-browser']
    ) {
      throw new UsageError('Use arbol org list [--json] or arbol org use [<org_…>] [--no-browser]');
    }
    const { name, profile } = await required();
    const organizations = await savedOrganizations(credentialsFor(name, profile.auth));
    if (values.json || !process.stdout.isTTY) {
      writeJson(organizations, json, 0);
    } else if (organizations.length === 0) {
      process.stdout.write('No organizations.\n');
    } else {
      const lines = organizations.map(({ current, id }) => `${current ? '*' : ' '} ${id}`);
      process.stdout.write(`${lines.join('\n')}\n`);
    }
    return;
  }
  if (positionals[0] === 'auth' || positionals[0] === 'org') {
    const action = positionals[0] === 'org' ? 'switch' : positionals[1];
    if (values.input) throw new UsageError('--input applies to operations only');
    // An auth command always acts: a dry run or a confirmation flag here would be silently ignored.
    if (values['dry-run'] || values.yes) {
      throw new UsageError('--dry-run and --yes apply to operations, not to auth commands');
    }
    if (values['no-browser'] && action !== 'login' && action !== 'switch') {
      throw new UsageError('--no-browser applies to arbol auth login and arbol org use');
    }
    // Scripts read JSON; a person at a terminal reads sentences.
    const jsonOutput = json || !process.stdout.isTTY;
    const saved = async (name: string) =>
      (await profiles.defaultName()) === name ? ` as profile ${name}, the default` : ` as profile ${name}`;
    switch (action) {
      case 'login': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth login [--profile <name>] [--no-browser]');
        }
        if (json) {
          throw new CliError('login_required', 'Approve the device login in a browser to continue.', {
            status: 'action_required', userActionRequired: true,
            next: [{ command: 'arbol auth login', argv: ['arbol', 'auth', 'login'] }],
          });
        }
        const name = named ?? (await profiles.defaultName()) ?? 'default';
        const existing = await profiles.get(name);
        const api = existing?.auth.api ?? chosenSignIn();
        if (process.env.ARBOL_SIGN_IN_URL && chosenSignIn() !== api) {
          throw new UsageError(
            `Profile ${name} signs in through ${api}, not ${chosenSignIn()}; name another with --profile <name>`
          );
        }
        // Sign-in as the API describes it: the CLI's WorkOS application and its issuer.
        const auth = await discover(api);
        const here = credentialsFor(name, auth);
        const signed = await signIn(auth, {
          noBrowser: values['no-browser'] || !interactive,
          preflight: () => here.store.get(here.loginKey('keyring-preflight', 'any')),
        });
        // Only a person's own organizations can share a profile.
        let destination = name;
        if (existing) {
          const before = credentialsFor(name, existing.auth);
          const current = await before.active().catch(() => null);
          if (
            current &&
            (current.subject !== signed.subject ||
              (named === undefined && current.organizationId !== signed.organizationId))
          ) {
            let choice: Placement;
            try {
              choice = await placement(name, current, signed, profiles, interactive);
            } catch (error) {
              // The login is not kept: its session is not left open behind it.
              await endSession(auth, signed.sessionId);
              throw error;
            }
            if (choice.kind === 'new') {
              destination = choice.name;
            } else if (choice.kind === 'replace') {
              const ended = await forgetAll(before);
              if (!ended) {
                process.stderr.write(`Profile ${name} was cleared locally. WorkOS did not confirm every sign-out.\n`);
              }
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
      case 'profiles': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth profiles [--json]');
        }
        const rows = await Promise.all(
          (await profiles.list()).map(async ({ name, profile, isDefault }) => {
            const credentials = credentialsFor(name, profile.auth);
            const active = await credentials.active().catch(() => null);
            return {
              name,
              kind: profile.kind,
              default: isDefault,
              api: chosenApi(),
              signIn: profile.auth.api,
              subject: active?.subject ?? null,
              organizationId: active?.organizationId ?? null,
            };
          })
        );
        if (jsonOutput) {
          writeJson(rows, json, 0);
          return;
        }
        if (!rows.length) {
          process.stdout.write('No profiles yet. Run arbol auth login.\n');
          return;
        }
        const width = Math.max(...rows.map((row) => row.name.length));
        for (const row of rows) {
          const organization = row.organizationId ?? 'signed out';
          const deployment = row.signIn === chosenSignIn() ? '' : `  (${row.signIn})`;
          process.stdout.write(`${row.default ? '*' : ' '} ${row.name.padEnd(width)}  ${organization}${deployment}\n`);
        }
        return;
      }
      case 'use': {
        const [, , name, extra] = positionals;
        if (!name || extra) {
          throw new UsageError('Usage: arbol auth use <profile>');
        }
        await profiles.setDefault(validProfileName(name));
        if (json) writeJson({ profile: name, outcome: 'selected' }, true);
        else process.stderr.write(`Commands now use profile ${name}.\n`);
        return;
      }
      case 'switch': {
        if (positionals.length > 3) {
          throw new UsageError('Usage: arbol org use [<org_…>] [--profile <name>] [--no-browser]');
        }
        if (!interactive && !positionals[2]) {
          throw new UsageError('Choose an organization with arbol org use <org_…>. Run arbol org list to see yours.',
            'missing_scope', { status: 'action_required' });
        }
        const { name, profile } = await required();
        const selection = await switchOrganization(credentialsFor(name, profile.auth), positionals[2], {
          noBrowser: values['no-browser'] || !interactive, json,
        });
        if (json) writeJson(selection, true);
        return;
      }
      case 'status': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth status [--profile <name>] [--organization org_…] [--check] [--json]');
        }
        const { name, profile } = await required();
        const api = profile.auth.api;
        if (values.check && process.env.ARBOL_SIGN_IN_URL && chosenSignIn() !== api) {
          throw new UsageError(`Profile ${name} signs in through ${api}, not ${chosenSignIn()} (ARBOL_SIGN_IN_URL)`);
        }
        const credentials = credentialsFor(name, profile.auth);
        const active = await credentials.select(organization);
        if (values.check) {
          await accessToken(credentials, active, { check: true });
        }
        const session = await credentials.session(active);
        const status = {
          credential: 'login',
          profile: name,
          api: chosenApi(),
          signIn: profile.auth.api,
          subject: active.subject,
          organizationId: active.organizationId,
          expiresAt: new Date(session.expiresAt).toISOString(),
          requiresLogin: sessionRequiresLogin(session),
          ...(values.check ? { verified: true } : {}),
        };
        if (jsonOutput) writeJson(status, json, 0);
        else {
          process.stdout.write(`Profile ${name}: ${active.subject} in ${active.organizationId}.\n`);
          if (values.check) process.stdout.write('WorkOS renewed and verified this session.\n');
          if (status.requiresLogin) {
            process.stdout.write(`The session has ended. Run arbol auth login --profile ${name}.\n`);
          } else {
            process.stdout.write(`The access token expires ${status.expiresAt} and renews automatically.\n`);
          }
        }
        return;
      }
      case 'logout': {
        if (positionals.length !== 2) {
          throw new UsageError('Usage: arbol auth logout [--profile <name>]');
        }
        const { name, profile } = await required();
        const credentials = credentialsFor(name, profile.auth);
        try {
          await logout(credentials, json);
        } finally {
          // A profile with no organization left signed in is gone with its last session.
          const remaining = await credentials.logins();
          if (!remaining.length) {
            await profiles.remove(name);
          }
        }
        if (json) writeJson({ profile: name, outcome: 'signed_out' }, true);
        return;
      }
      default: {
        throw new UsageError('Unknown auth command. Run arbol --help.');
      }
    }
  }
  if (!found) {
    throw new UsageError(
      `Unknown command: arbol ${positionals.join(' ')}\nServices: ${SERVICES.join(', ')}. Run arbol --help.`,
      'unknown_command'
    );
  }
  if (values['no-browser']) {
    throw new UsageError('--no-browser applies to arbol auth login and arbol org use');
  }
  const { command } = found;
  const rest = positionals.slice(found.name.split(' ').length);
  if (rest.length !== (command.pathField ? 1 : 0)) {
    throw new UsageError(`Usage: ${usage(found.name, command)}`);
  }
  let input: Record<string, unknown>;
  try {
    input = values.input ? JSON.parse(await readInput(values.input)) : {};
  } catch {
    // Parser errors can quote private input.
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
      `Invalid input: ${reasons.slice(0, 5).join('; ')}${reasons.length > 5 ? '; …' : ''}`,
      'invalid_arguments',
      { data: { issues: (validate.errors ?? []).map((error) => ({
        field: error.instancePath || 'input', reason: error.keyword, message: error.message,
      })) } }
    );
  }
  const operation = command.operation;
  if (values['dry-run']) {
    const chosen = useKey ? null : await selected();
    const api = chosenApi();
    let target: { id: string | null; source: string } = {
      id: organization ?? null,
      source: useKey ? 'workos-api-key' : organization ? 'argument' : 'unavailable',
    };
    if (!organization && chosen) {
      const credentials = credentialsFor(chosen.name, chosen.profile.auth);
      const active = await credentials.active({ createDirectory: false }).catch(() => null);
      if (active) target = { id: active.organizationId, source: 'saved-login' };
    }
    const request = await dryRun(api, operation, input, !command.authorization.allowUserSession);
    writeJson({ ...request, organization: target }, json);
    return;
  }
  if (useKey && !command.authorization.allowApiKey) {
    throw new UsageError('This operation requires a personal session. Sign in with arbol auth login.');
  }
  if (!useKey && !command.authorization.allowUserSession) {
    throw new UsageError('Supply an organization key through ARBOL_WORKOS_API_KEY or --api-key-stdin.');
  }
  const { confirmation } = command;
  if (confirmation && !values.yes && !interactive) {
    throw new UsageError(`${confirmation}\nPass --yes to confirm it.`, 'confirmation_required', {
      status: 'action_required',
      userActionRequired: true,
      data: { effects: { summary: confirmation }, organizationId: organization ?? null },
    });
  }
  let client: ReturnType<typeof createClient>;
  if (useKey) {
    if (pipedKey && process.stdin.isTTY) throw new UsageError('Pipe the WorkOS API key without echoing it');
    const apiKey = pipedKey ? (await stdin(16386)).replace(/\r?\n$/, '') : environmentKey;
    if (!apiKey || !/^[A-Za-z0-9_~-]{1,16384}$/.test(apiKey) || /^arb_(live|test)_/i.test(apiKey)) {
      throw new UsageError('Supply a new WorkOS API key', 'invalid_api_key');
    }
    if (confirmation && !values.yes) await confirm(`${confirmation}\nOrganization selected by the WorkOS key.`);
    client = createClient({ baseUrl: chosenApi(), apiKey });
  } else {
    const { name, profile } = await required();
    const credentials = credentialsFor(name, profile.auth);
    const selectedLogin = await credentials.select(organization);
    if (confirmation && !values.yes) {
      await confirm(`${confirmation}\nOrganization: ${selectedLogin.organizationId}`);
    }
    const token = await accessToken(credentials, selectedLogin);
    client = createClient({ baseUrl: chosenApi(), token });
  }
  let data: unknown;
  try {
    data = await call(client, operation, input);
  } catch (error) {
    // A write that got no answer may still have happened.
    if (command.effect !== 'read'
      && (!(error instanceof ApiError) || error.status >= 500 || apiFailure(error).code === 'OUTCOME_UNKNOWN')) {
      const requestId = error instanceof ApiError ? apiFailure(error).requestId : undefined;
      throw new CliError('unknown_outcome',
        'The outcome is unknown. Check whether the operation succeeded before repeating it.',
        { requestId, retryable: false, data: { operation } }
      );
    }
    throw error;
  }
  writeJson(data, json);
  // A write's answer may go to a file; say on the terminal that it happened, so it is not repeated.
  if (!json && command.effect === 'write') {
    process.stderr.write(`Done: ${command.operation}.\n`);
  }
}

type Client = ReturnType<typeof createClient>;

/**
 * One public operation through the SDK property path Forge generated. Uva adds no envelope: a service
 * whose answer is its own `{ success, data }` returns its data, any other answer is returned as it is.
 */
async function call(client: Client, name: string, input: Record<string, unknown>): Promise<unknown> {
  const operation = SDK_OPERATIONS.get(name);
  const method = operation?.sdkPath.reduce<unknown>(
    (node, key) => (node as Record<string, unknown> | undefined)?.[key],
    client
  );
  if (typeof method !== 'function') {
    throw new Error(`${name} is not an operation of @arbol-ai/sdk; update the CLI`);
  }
  const answer: unknown = await method(input);
  if (answer && typeof answer === 'object' && 'success' in answer && answer.success === true && 'data' in answer) {
    return answer.data;
  }
  if (operation?.bareResponse && answer && typeof answer === 'object') {
    return answer;
  }
  throw new Error('The operation returned an invalid response');
}

/** The request the SDK would send, caught before it leaves this machine. */
class Unsent extends Error {
  constructor(readonly request: { method: string; url: string; body?: unknown; headers?: Record<string, string> }) {
    super('dry run');
  }
}

/** The request an operation would send: its method, URL and body, as the SDK builds them. */
async function dryRun(api: string, name: string, input: Record<string, unknown>, keyOnly: boolean) {
  const capture = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    // Only expose the write key. The SDK also attaches authorization to this request.
    const key = new Headers(init?.headers).get('Idempotency-Key');
    throw new Unsent({
      ...(key ? { headers: { 'Idempotency-Key': key } } : {}),
      method: init?.method ?? 'GET',
      url: String(url),
      ...(body === undefined ? {} : { body }),
    });
  };
  // The token is never sent: the request stops at `capture`.
  const auth = keyOnly ? { apiKey: 'dry-run' } : { token: 'dry-run' };
  const client = createClient({ baseUrl: api, ...auth, fetch: capture as typeof fetch });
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

/**
 * `arbol update`: npm's latest release, installed the way this copy was (src/update.ts). With --check it
 * only says whether one is newer. A copy run from source, or through npx, says how to update instead.
 */
async function update({ check, json }: { check: boolean; json: boolean }): Promise<void> {
  if (VERSION === 'dev') {
    throw new UsageError('This arbol runs from source; update it with git pull.');
  }
  const latest = await latestVersion();
  const newer = isNewer(latest, VERSION);
  if (!newer || check) {
    const outcome = newer ? 'available' : 'current';
    if (json) {
      writeJson({ current: VERSION, latest, outcome }, true);
    } else if (newer) {
      process.stdout.write(`arbol ${latest} is available; this is ${VERSION}. Run arbol update.\n`);
    } else {
      process.stdout.write(`arbol ${VERSION} is the latest release.\n`);
    }
    return;
  }
  const installer = await installerFor(process.argv[1] ?? '', latest);
  if (installer.kind === 'manual') {
    throw new CliError('update_unavailable', `arbol ${latest} is available, but this copy cannot update itself. ${installer.reason}`);
  }
  process.stderr.write(`Updating arbol ${VERSION} to ${latest} with ${installer.command}…\n`);
  await runInstaller(installer);
  if (json) {
    writeJson({ current: VERSION, latest, outcome: 'updated' }, true);
    return;
  }
  process.stderr.write(`Updated arbol to ${latest}.\n`);
}

/** Consequential operations require explicit consent with no affirmative default. */
async function confirm(sentence: string): Promise<void> {
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  const abort = new AbortController();
  prompt.once('SIGINT', () => abort.abort());
  prompt.once('close', () => abort.abort());
  try {
    const answer = await prompt.question(`${sentence}\nConfirm? (y/N) `, { signal: abort.signal })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return '';
        throw error;
      });
    if (!/^y(?:es)?$/i.test(answer.trim())) throw new CliError('canceled', 'Canceled. Nothing was sent.', { exitCode: 130 });
  } finally {
    prompt.close();
  }
}

/** Suggest a unique profile name from the WorkOS organization identifier. */
export function suggestedName(organizationId: string, taken: readonly string[]): string {
  const base =
    folded(organizationId)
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
  current: Login,
  signed: Session,
  profiles: Profiles,
  interactive: boolean
): Promise<Placement> {
  const now = `${signed.organizationId} as ${signed.subject}`;
  const before = `${current.organizationId} as ${current.subject}`;
  if (!interactive) {
    throw new UsageError(
      `You signed in to ${now}, but profile ${profile} is ${before}. Nothing was saved: run arbol auth login --profile <name> to keep both, or arbol auth logout first to replace it.`
    );
  }
  const taken = (await profiles.list()).map(({ name }) => name);
  const suggestion = suggestedName(signed.organizationId, taken);
  const sameUser = current.subject === signed.subject;
  process.stderr.write(
    `You signed in to ${now}.\nProfile ${profile} is ${before}.\n  1. Save it as a new profile (${suggestion})\n  2. Replace profile ${profile} with it\n`
  );
  if (sameUser) process.stderr.write(`  3. Add this organization to profile ${profile}\n`);
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const question = sameUser ? 'Choose 1, 2 or 3 [1]: ' : 'Choose 1 or 2 [1]: ';
    const answer = (await prompt.question(question)).trim() || '1';
    if (answer === '2') {
      return { kind: 'replace' };
    }
    if (answer === '3' && sameUser) {
      return { kind: 'add' };
    }
    if (answer !== '1') {
      throw new UsageError('Invalid selection. Nothing was saved.');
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

// A public client has no directory access. Only list sessions this person approved locally.
async function savedOrganizations(credentials: Credentials) {
  const active = await credentials.active();
  const logins = await credentials.logins();
  return logins
    .filter((entry) => entry.subject === active.subject)
    .map((entry) => ({ id: entry.organizationId, current: entry.key === active.key }));
}

/** Lowercase, without accents, for help search and profile suggestions. */
function folded(value: string): string {
  return value
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

async function switchOrganization(
  credentials: Credentials,
  organizationId: string | undefined,
  { noBrowser, json }: { noBrowser: boolean; json: boolean }
) {
  const active = await credentials.active();
  if (!organizationId) {
    const saved = await savedOrganizations(credentials);
    const prompt = createInterface({ input: process.stdin, output: process.stderr });
    try {
      for (const [index, org] of saved.entries()) {
        process.stderr.write(`${index + 1}. ${org.id}\n`);
      }
      const answer = (await prompt.question('Organization number or WorkOS ID: ')).trim();
      organizationId = saved[Number(answer) - 1]?.id ?? answer;
    } finally {
      prompt.close();
    }
  }
  if (!ORGANIZATION_ID.test(organizationId)) {
    throw new UsageError('Choose an exact WorkOS organization ID (org_…).');
  }
  const saved = await credentials.savedOrganization(active, organizationId);
  if (saved) {
    const session = await credentials.session(saved).catch(() => null);
    if (session && !sessionRequiresLogin(session)) {
      await credentials.use(saved);
      if (!json) process.stderr.write(`Using ${organizationId}.\n`);
      return { organizationId, outcome: 'selected' };
    }
  }
  if (json) {
    const argv = ['arbol', 'org', 'use', organizationId, '--profile', credentials.profile];
    throw new CliError('login_required', 'Approve this organization in a browser before switching.', {
      status: 'action_required', userActionRequired: true, next: [{ argv, command: argv.join(' ') }],
    });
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

/**
 * What a failed call says. Uva and the services answer an RFC 9457 problem (`application/problem+json`:
 * `type`, `title`, `status`, `code`); some services still answer their own `{ error: { code, message } }`.
 * Never print a problem's `detail` or a validation payload: they may echo what was sent.
 */
function apiFailure(error: ApiError) {
  const body = (error.details && typeof error.details === 'object' ? error.details : {}) as {
      type?: unknown;
      title?: unknown;
      code?: unknown;
      error?: { code?: unknown; message?: unknown };
      metadata?: { requestId?: unknown };
  };
  const code = body.error?.code ?? body.code;
  const message = body.error?.message ?? body.title;
  const requestId = body.metadata?.requestId ?? error.response.headers.get('x-request-id');
  const wait = error.retryAfterMs;
  return {
    code: typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code) ? code : `HTTP_${error.status}`,
    message: typeof message === 'string' && message.length <= 500 ? message : 'The Arbol API rejected the request.',
    status: error.status,
    type: typeof body.type === 'string' && /^https:\/\/[^\s]{1,500}$/.test(body.type) ? body.type : undefined,
    requestId: typeof requestId === 'string' ? requestId : undefined,
    retryAfterSeconds: wait === undefined ? undefined : Math.ceil(wait / 1000),
  };
}

export function describeFailure(error: unknown): string {
  if (error instanceof ApiError) {
    const { code, message, requestId, retryAfterSeconds } = apiFailure(error);
    const wait = retryAfterSeconds ? ` Try again in ${retryAfterSeconds} s.` : '';
    return `${code}: ${message}${wait}${requestId ? ` [request ${requestId}]` : ''}`;
  }
  if (error instanceof CliError && error.details.requestId) {
    return `${error.message} [request ${error.details.requestId}]`;
  }
  return error instanceof Error ? error.message : 'Arbol command failed';
}

function errorReason(code: string): string {
  return /^[a-z][a-z0-9_]*$/i.test(code) ? code.toLowerCase() : 'api_error';
}

export function describeMachineFailure(error: unknown) {
  if (error instanceof CliError) {
    const { exitCode: _exitCode, status = 'error', ...details } = error.details;
    const [message] = error.message.split('\n');
    return { status, reason: error.reason, message, ...details };
  }
  if (error instanceof ApiError) {
    const { code, message, status, type, requestId, retryAfterSeconds } = apiFailure(error);
    return {
      status: 'error', reason: errorReason(code), code, message, httpStatus: status,
      ...(type ? { type } : {}), ...(requestId ? { requestId } : {}),
      // Only a read gets here with a 5xx, and it changed nothing: a change that failed so is an `unknown_outcome`.
      ...(status >= 500 ? { retryable: true } : {}),
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    };
  }
  return { status: 'error', reason: 'command_failed', message: error instanceof Error ? error.message : 'Arbol command failed' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const argv = process.argv.slice(2);
  try {
    await main(argv);
  } catch (error) {
    if (routingArgs(argv).values.json === true) process.stderr.write(`${JSON.stringify(describeMachineFailure(error))}\n`);
    else process.stderr.write(`arbol: ${describeFailure(error)}\n`);
    process.exitCode = error instanceof CliError ? error.details.exitCode ?? 1 : 1;
  }
}
