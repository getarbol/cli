import { optionsFor } from './fields';
import type { InputField, Need } from './fields';
import { asks, fieldsOf, idPattern, inspection, limitsOf, listing, outcome } from './results';
import type { Inspection, Listing } from './results';
import { commandOf, partsOf, plural, selector, singular } from './names';
import { kebab, queryKind } from './projection';
import type { QueryKind } from './projection';

import { reachesItself } from './references';
import { object, objectInput } from './json';
import type { JsonObject } from './json';

export type { InputField, JsonObject, QueryKind };

// oxlint-disable-next-line no-control-regex -- generated code embeds these as comments: no control character.
const TITLE = /^[^\u0000-\u001F\u007F\u2028\u2029]{1,200}$/;
// oxlint-disable-next-line no-control-regex -- line breaks only as LF.
const DESCRIPTION = /^[^\u0000-\u0009\u000B-\u001F\u007F\u2028\u2029]{0,8000}$/;

/** Text every client embeds: refused, not escaped, when it could end the comment that holds it. */
function words(value: string, rule: RegExp, at: string): string {
  if (!rule.test(value)) {
    throw new Error(`${at} has a control character or is too long`);
  }
  return value;
}
export interface Operation {
  /** Its public name, `<namespace>.<native id>`: `manglar.sql.run`, `saman.agents.versions.list`. */
  id: string;
  namespace: string;
  allowUserSession: boolean;
  allowApiKey: boolean;
  /** The success response is the owner's own object, not the `{ success, data, error, metadata }` envelope. */
  bareResponse: boolean;
  verb: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  /** The input fields carried in the path, in its order, and what each argument is called: `<agent>`. */
  pathFields: { name: string; label: string; description: string; from?: string[] }[];
  /** The input fields sent in the query string, each with its representation (generation/projection.ts). */
  query: Record<string, QueryKind>;
  /** The input fields sent as headers, by the header's name. */
  headers: Record<string, string>;
  /** What the request carries besides them: the remaining fields as JSON, a file's bytes, or nothing. */
  body: 'json' | 'optional-json' | 'file' | null;
  /** The answer is a file's bytes, not JSON. */
  download: boolean;
  command: string[];
  fields: InputField[];
  /** The options it cannot do without: one list, or one for each branch when its input is a union. */
  needs: Need[][];
  inputSchema: JsonObject;
  inputType: string;
  inputOptional: boolean;
  /** The named type of the data a successful call returns (the response envelope's `data`). */
  outputType: string;
  title: string;
  description: string;
  effect: 'read' | 'write' | 'delete';
  /** It only answers, whatever its HTTP method. */
  question: boolean;
  /** What a successful call did, in the past tense (`created`); null when it only answers a question. */
  outcome: string | null;
  /** The command that shows what a change left behind. */
  inspect: Inspection | null;
  listing: Listing;
  scopes: string[];
  scopeMatch: 'any' | 'all';
}
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const BYTES = 'application/octet-stream';

/** An operation the CLI has no command shape for yet: skipped, never published broken. */
class Unsupported extends Error {}
const SEGMENT = /^[a-z][a-zA-Z0-9]*$/;
const SERVICE = /^[a-z][a-z0-9-]*$/;
const pascal = (value: string) =>
  value
    .split(/[-.]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

function assertLocalReferences(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertLocalReferences(item);
    }
    return;
  }
  if (!object(value)) {
    return;
  }
  if ('$ref' in value && (typeof value.$ref !== 'string' || !value.$ref.startsWith('#/components/'))) {
    throw new Error('Contracts must be bundled: only local #/components references are permitted.');
  }
  // Remote schema resolution is never a generation-time network dependency.
  if ('$dynamicRef' in value || '$recursiveRef' in value) {
    throw new Error('Dynamic schema references require an explicit compiler adapter.');
  }
  for (const child of Object.values(value)) {
    assertLocalReferences(child);
  }
}

/** A body field the CLI can take as a flag: a scalar or a list of strings, else none. */
function scalarKind(
  schema: unknown,
  components: JsonObject,
  recursive: (name: string) => boolean
): QueryKind | null {
  return queryKind(schema, (reference) => {
    const name = /^#\/components\/schemas\/(.+)$/.exec(reference)?.[1];
    // A schema that reaches itself is never a scalar, and would never end.
    return name && !recursive(name) ? components[name] : undefined;
  });
}

/** Whether an object has only properties that a query can say one by one: `startedAt[gte]=2026-12-20`. */
const holdsScalars = (schema: JsonObject, components: JsonObject, recursive: (name: string) => boolean): boolean => {
  const held = Object.values(object(schema.properties) ? schema.properties : {});
  const kinds = held.map((property) => scalarKind(property, components, recursive));
  return kinds.length > 0 && kinds.every((kind) => kind !== null && kind !== 'list');
};

/**
 * The `data` of a success envelope (`{ success, data, error, metadata }`), through a component
 * reference or a union of envelopes, never the branch whose `success` is `false`.
 */
function successData(
  schema: unknown,
  components: JsonObject,
  seen = new Set<unknown>()
): JsonObject | undefined {
  if (!object(schema) || seen.has(schema)) {
    return undefined;
  }
  seen.add(schema);
  const name =
    typeof schema.$ref === 'string' ? /^#\/components\/schemas\/(.+)$/.exec(schema.$ref)?.[1] : undefined;
  if (name) {
    return successData(components[name], components, seen);
  }
  const properties = object(schema.properties) ? schema.properties : undefined;
  if (
    properties &&
    object(properties.data) &&
    object(properties.success) &&
    properties.success.const !== false
  ) {
    return properties.data;
  }
  for (const branch of [
    ...(Array.isArray(schema.oneOf) ? schema.oneOf : []),
    ...(Array.isArray(schema.anyOf) ? schema.anyOf : []),
  ]) {
    const data = successData(branch, components, seen);
    if (data) {
      return data;
    }
  }
  return undefined;
}

/** Who a scheme admits, by its standard `type`: OAuth 2 is a person's session, HTTP bearer an API key. */
function schemeKinds(securitySchemes: unknown): Map<string, 'session' | 'key'> {
  const kinds = new Map<string, 'session' | 'key'>();
  for (const [name, scheme] of Object.entries(object(securitySchemes) ? securitySchemes : {})) {
    if (object(scheme) && scheme.type === 'oauth2') {
      kinds.set(name, 'session');
    } else if (object(scheme) && scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'bearer') {
      kinds.set(name, 'key');
    }
  }
  return kinds;
}

/** The permissions one kind of credential needs: any of several single ones, or all of one list. */
function needs(id: string, grants: readonly string[][]): { scopes: string[]; scopeMatch: 'any' | 'all' } {
  if (grants.length > 1 && grants.some((grant) => grant.length !== 1)) {
    throw new Error(`${id}: security mixes alternative and combined permissions`);
  }
  return {
    scopes: [...new Set(grants.flat())],
    scopeMatch: grants.length === 1 && grants[0].length > 1 ? 'all' : 'any',
  };
}

/**
 * Who may call an operation and with which permissions, from its OpenAPI `security`. Each requirement
 * names one scheme, known by its type: OAuth 2 (a person's session) or HTTP bearer (an API key), each
 * with the permissions it needs. Several requirements of one permission each accept any of them; one
 * requirement listing several needs all of them. When both kinds list permissions they must agree. A
 * requirement with no permission (`[]`) admits any session or key, without naming what it needs.
 */
function permissions(id: string, security: unknown, kinds: Map<string, 'session' | 'key'>) {
  const session: string[][] = [];
  const key: string[][] = [];
  if (!Array.isArray(security) || !security.length) {
    throw new Error(`${id}: security must list an OAuth 2 or API-key requirement`);
  }
  for (const grant of security) {
    const [name, scopes] = object(grant) && Object.keys(grant).length === 1 ? Object.entries(grant)[0] : [];
    const kind = typeof name === 'string' ? kinds.get(name) : undefined;
    if (
      !kind ||
      !Array.isArray(scopes) ||
      !scopes.every((scope) => typeof scope === 'string' && scope.length > 0)
    ) {
      throw new Error(`${id}: security must list an OAuth 2 or API-key requirement`);
    }
    (kind === 'session' ? session : key).push(scopes as string[]);
  }
  const named = key.filter((grant) => grant.length > 0);
  if (named.length !== key.length && key.length !== 1) {
    throw new Error(`${id}: an API-key requirement without permissions must be the only one`);
  }
  const human = session.length ? needs(id, session) : undefined;
  const machine = named.length ? needs(id, named) : undefined;
  if (
    human && machine &&
    (human.scopeMatch !== machine.scopeMatch ||
      JSON.stringify(human.scopes.toSorted()) !== JSON.stringify(machine.scopes.toSorted()))
  ) {
    throw new Error(`${id}: the OAuth 2 and API-key requirements need different permissions`);
  }
  return {
    allowUserSession: session.length > 0,
    allowApiKey: key.length > 0,
    ...(human ?? machine ?? { scopes: [], scopeMatch: 'any' as const }),
  };
}

interface Parameter {
  name: string;
  /** Its name in the request. */
  wire: string;
  in: 'path' | 'query' | 'header';
  required: boolean;
  /** How OpenAPI says that it is written: `deepObject`, for an object in the query. */
  style: unknown;
  schema: JsonObject;
}

/** A header as an input field: `Idempotency-Key` is `idempotencyKey`, `x-file-name` is `fileName`. */
const headerField = (header: string) =>
  header.toLowerCase().replace(/^x-/, '').replaceAll(/-([a-z0-9])/g, (_all, letter: string) => letter.toUpperCase());

/** A field the API still answers to and no longer wants. A new client never offers it. */
const isDeprecated = (schema: unknown) =>
  object(schema) &&
  (schema.deprecated === true || (typeof schema.description === 'string' && /^deprecated\b/i.test(schema.description)));

/**
 * An operation's parameters, the path item's first, each resolved and with its description on its
 * schema, where a client reads it. Credentials and cookies are never parameters.
 */
function operationParameters(
  id: string,
  shared: unknown,
  own: unknown,
  components: JsonObject
): Parameter[] {
  const byKey = new Map<string, Parameter>();
  for (const listed of [shared, own]) {
    if (listed === undefined) {
      continue;
    }
    if (!Array.isArray(listed)) {
      throw new Error(`${id}: parameters must be a list`);
    }
    for (const entry of listed) {
      const name = object(entry) && typeof entry.$ref === 'string'
        ? /^#\/components\/parameters\/(.+)$/.exec(entry.$ref)?.[1] : undefined;
      const parameter = name && object(components.parameters) ? components.parameters[name] : entry;
      if (
        !object(parameter) ||
        typeof parameter.name !== 'string' ||
        !['path', 'query', 'header'].includes(String(parameter.in)) ||
        !object(parameter.schema)
      ) {
        throw new Error(`${id}: unsupported parameter ${JSON.stringify(object(parameter) ? parameter.name : entry)}`);
      }
      if (parameter.in === 'header' && /^(?:authorization|cookie|host|x-api-key)$/i.test(parameter.name)) {
        throw new Error(`${id}: a credential cannot be a parameter`);
      }
      // A list travels comma separated, as every published one declares.
      if (parameter.in === 'query' && parameter.schema.type === 'array' && parameter.explode !== false) {
        throw new Unsupported(`${id}: query parameter ${parameter.name} repeats instead of joining its values`);
      }
      const schema =
        typeof parameter.description === 'string' && parameter.schema.description === undefined
          ? { ...parameter.schema, description: parameter.description }
          : parameter.schema;
      byKey.set(`${String(parameter.in)}:${parameter.name}`, {
        name: parameter.in === 'header' ? headerField(parameter.name) : parameter.name,
        wire: parameter.name,
        in: parameter.in as Parameter['in'],
        required: parameter.required === true,
        style: parameter.style,
        schema,
      });
    }
  }
  return [...byKey.values()].filter(({ required, schema }) => required || !isDeprecated(schema));
}

/** A schema behind its `#/components/schemas` references. */
function dereference(schema: unknown, components: JsonObject): unknown {
  let value = schema;
  for (let depth = 0; object(value) && typeof value.$ref === 'string'; depth += 1) {
    const name = /^#\/components\/schemas\/(.+)$/.exec(value.$ref)?.[1];
    if (!name || depth > 16) {
      return undefined;
    }
    value = components[name];
  }
  return value;
}

/**
 * The document, with a file's bytes marked as OpenAPI 3.1 marks them (`contentEncoding`) also where a service
 * says it only in words (`Base64-encoded RIPS ZIP.`), so that the CLI encodes the file by itself.
 */
const withEncodings = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(withEncodings);
  }
  if (!object(value)) {
    return value;
  }
  const next = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, withEncodings(child)]));
  const isBytes = next.type === 'string' && /^base64\b/i.test(String(next.description));
  return isBytes ? { ...next, contentEncoding: 'base64' } : next;
};

/** What a request carries besides its parameters. */
function bodyKind(id: string, method: string, requestBody: unknown): Operation['body'] {
  if (requestBody === undefined) {
    return null;
  }
  const types = object(requestBody) && object(requestBody.content) ? Object.keys(requestBody.content) : [];
  if (method === 'get' || types.length !== 1 || !['application/json', BYTES].includes(types[0])) {
    throw new Unsupported(`${id}: a request body must be one JSON object or a file's bytes, and a GET has none`);
  }
  if (types[0] === BYTES) {
    return 'file';
  }
  return (requestBody as JsonObject).required === true ? 'json' : 'optional-json';
}

/** An object's schema without its deprecated fields, unless the API requires one. */
const current = (schema: JsonObject): JsonObject => {
  const required = Array.isArray(schema.required) ? schema.required : [];
  const kept = Object.entries(schema.properties as JsonObject).filter(
    ([name, field]) => required.includes(name) || !isDeprecated(field)
  );
  return { ...schema, properties: Object.fromEntries(kept) };
};

const ACRONYMS: ReadonlySet<string> = new Set(['rips', 'sql']);

/**
 * A title as a sentence: `List Appointments` is `List appointments`. One written from the HTTP method
 * (`Create a sql`, for a POST that runs one) says what the operation's own name says: `Run SQL`. A name that is only
 * what it does (`appointments.notifications.list`) is of what the title says: `List appointment notifications`. A POST
 * that somebody says gets something (`Get the translations of codes`) keeps its own words.
 */
const sentence = (title: string, verb: string, method: string): string => {
  const [first, ...rest] = title.split(' ');
  // `bookAgentAppointment` books an appointment: whom the operation is for is not part of what it does.
  const own = verb.split(/(?=[A-Z])(?!Agent[A-Z])|Agent(?=[A-Z])/).filter(Boolean).map((word) => word.toLowerCase());
  if (first === (method === 'get' ? 'Get' : 'Create') && (own[0] !== first.toLowerCase() || !rest.length)) {
    const [start, ...said] = own.map((word) => (ACRONYMS.has(word) ? word.toUpperCase() : word));
    const words = said.length ? said : rest.map((word) => (/^[A-Z][a-z]+$/.test(word) ? word.toLowerCase() : word));
    return [start.charAt(0).toUpperCase() + start.slice(1), ...words].join(' ');
  }
  return rest.length && rest.every((word) => /^[A-Z][a-z]+$/.test(word) && !/^(?:Agents?|Knowledge)$/.test(word))
    ? [first, ...rest.map((word) => word.toLowerCase())].join(' ')
    : title;
};

/**
 * The one object a client takes for an operation: its JSON request body's fields (each branch of a
 * union keeps its own) with its path, query and header parameters added.
 */
function inputSchema(
  id: string,
  parameters: readonly Parameter[],
  requestBody: unknown,
  components: JsonObject
): JsonObject {
  const properties = Object.fromEntries(parameters.map(({ name, schema }) => [name, schema]));
  const required = parameters.filter((parameter) => parameter.required).map(({ name }) => name);
  if (new Set(parameters.map(({ name }) => name)).size !== parameters.length) {
    throw new Error(`${id}: two parameters share one name`);
  }
  if (requestBody === undefined) {
    return {
      type: 'object',
      properties,
      ...(required.length ? { required } : {}),
      additionalProperties: false,
    };
  }
  const content = (requestBody as { content: Record<string, JsonObject> }).content;
  const body = dereference(content['application/json'].schema, components);
  const branch = (value: unknown): JsonObject => {
    const schema = dereference(value, components);
    if (!object(schema) || schema.type !== 'object' || !object(schema.properties)) {
      throw new Unsupported(`${id}: the request body must be an object or a union of objects`);
    }
    if (Object.keys(properties).some((name) => name in (schema.properties as JsonObject))) {
      throw new Error(`${id}: a parameter and a body field share one name`);
    }
    const all = [...(Array.isArray(schema.required) ? (schema.required as string[]) : []), ...required];
    const { required: _, ...rest } = schema;
    return current({
      ...rest,
      properties: { ...schema.properties, ...properties },
      ...(all.length ? { required: all } : {}),
    });
  };
  if (object(body) && body.type === undefined && (Array.isArray(body.anyOf) || Array.isArray(body.oneOf))) {
    const key = Array.isArray(body.anyOf) ? 'anyOf' : 'oneOf';
    return { ...body, [key]: (body[key] as unknown[]).map(branch) };
  }
  return branch(body);
}

/**
 * The API's words in this CLI's names. A description is written for whoever reads the API, its SDKs or its MCP
 * tools: `agentId` is `--agent` here, `startedAt[gte]` is `--since`, and `agents.update`, `updateAgent`, `update_agent`
 * or its route is `arbol saman agents update`.
 */
const translator = (op: Operation, operations: readonly Operation[]) => {
  const own = operations.filter(({ namespace }) => namespace === op.namespace);
  // `listAgentPatientAppointments` is the tool `list_patient_appointments`: one never hides another's own name.
  const named = (name: (verb: string) => string) =>
    own.map(({ verb, command }) => [name(verb), command.join(' ')] as const);
  const commands = new Map([...named((verb) => verb.replace(/Agent(?=[A-Z])/, '')), ...named((verb) => verb)]);
  // One whose name says its resource is spoken of by all of it: `conversations.messages.list`.
  const whole = new Map(own.map(({ id, command }) => [[...partsOf(id).resource, partsOf(id).verb].join('.'), command.join(' ')]));
  const options = new Map([
    // What an object holds is spoken of by its own name: `documentType` is `--patient-document-type`.
    ...op.fields.map(({ name, flag }) => [name.split('.').at(-1) ?? name, `--${flag}`] as const),
    ...op.fields.map(({ name, flag }) => [name, `--${flag}`] as const),
    ...op.pathFields.map(({ name, label }) => [name, `<${label}>`] as const),
  ]);
  const routes = new Map(operations.map((other) => [route(other), other.command.join(' ')]));
  const ends = /(?<=\b(?:paired with|not before) )(?:from|to)\b/g;
  const sendsFile = op.fields.some(({ kind }) => kind === 'file');
  // What has no option of its own has those of what it holds.
  const held = Map.groupBy(op.fields.filter(({ name }) => name.includes('.')), ({ name }) => name.split('.')[0]);
  const groups = new Map([...held].map(([name, fields]) =>
    [name, fields.some(({ item }) => item) ? fields.map(({ flag }) => `--${flag}`).join('` or `') : `--${kebab(name)}-…`]));
  return (text: string): string => {
    // One that opens with a list of values (`outcome`, `status`, …) speaks of those, whatever they are named after.
    const isValues = /^`\w+`,/.test(text);
    return text
      // What other ways to call the platform there are is nothing to somebody who has this one.
      .replaceAll(/\bNot an AI tool[;:] ([a-z])/g, (_all, letter: string) => letter.toUpperCase())
      .replaceAll(/; not an AI tool(?=\.)/g, '')
      .replaceAll(/\s?[^.!?\n]*(?:\bnot an AI tool\b|\bskill\b|\bget_skill\b)[^.!?\n]*[.!?]/gi, '')
      // The CLI encodes a file by itself.
      .replaceAll(sendsFile ? /^Base64(?:-encoded)? |,? (?:in|as) (?:standard )?base64\b|\bbase64(?: (?=file)|, )/g : /(?!)/g, '')
      .replaceAll(/`([A-Z]+ \/[^`\s]+)`/g, (all, spoken: string) => (routes.has(spoken) ? `\`arbol ${routes.get(spoken)}\`` : all))
      .replaceAll(/(`?)\b([a-z][A-Za-z]*(?:\.[a-z][A-Za-z]*)+)\b\1/g, (all, _tick: string, name: string) =>
        whole.has(name) ? `\`arbol ${whole.get(name)}\`` : all)
      .replaceAll(/\b([a-z][A-Za-z]*)\[([a-z]+)\]/g, (all, name: string, held: string) => options.get(`${name}.${held}`) ?? all)
      .replaceAll(/\bexpand(?:\[\])?=(?=\w)/g, '--expand ')
      .replaceAll(ends, (name) => options.get(name) ?? name)
      .replaceAll(/(?<!kind )(`?)\b([a-z][A-Za-z0-9]*(?:_[a-z0-9]+)*)\b\1(?!\w|\.\w|: ?null\b)/g, (all, tick: string, word: string) => {
        const name = word.replaceAll(/_([a-z0-9])/g, (_all, letter: string) => letter.toUpperCase());
        const command = name === name.toLowerCase() ? undefined : commands.get(name);
        // A plain word may be a value or a word of the sentence, such as `status`: only `q` is surely a field, and so
        // is `page` when it is written as one.
        const isName = !isValues && (word === 'q' || (tick && word === 'page') || word !== word.toLowerCase());
        const option = isName ? options.get(word) : tick ? groups.get(word) : undefined;
        return command ? `\`arbol ${command}\`` : option ? `${tick}${option}${tick}` : all;
      })
      // `channelType: voice` is typed `--channel-type voice`.
      .replaceAll(/(--[a-z][a-z-]*): ?(?=[a-z0-9"'])/g, '$1 ')
      .trim();
  };
};

/** How an operation is spoken of by its route: `GET /v1/integrations`. */
const route = ({ method, path }: Operation) => `${method} ${path}`;

/** The schema of what is at a place of an input, a JSON Pointer. */
const schemaAt = (input: JsonObject, at: string, schemas: JsonObject): unknown =>
  at.split('/').slice(1).reduce<unknown>((schema, name) => fieldsOf(schema, schemas)[name]?.[0], input);

/**
 * The command that lists what an id names: the one its description speaks of by its route, the one its own route goes
 * through, or the service's list of that name, its own before one inside another resource (`resource` and `resourceIds`
 * are in `caoba resources list`, and not in `caoba availability resources list`). A field that does not say in its name
 * that it takes an id is known by its pattern, or because it takes what the `get` of its name does (`template` and
 * `templates/{templateId}`). One called otherwise (`subjectContact`) is in the list beside the `get` that takes one like
 * it.
 */
const source = (
  op: Operation,
  { name, at = `/${name}`, flag, description }: { name: string; at?: string; flag?: string; description: string },
  operations: readonly Operation[],
  schemas: JsonObject
): string[] | undefined => {
  const field = name.split('.').at(-1) ?? name;
  const limits = (input: JsonObject, place: string) => limitsOf(schemaAt(input, place, schemas), schemas);
  const own = limits(op.inputSchema, at);
  const isId = /Ids?$/.test(field) || operations.some((other) => own && other.namespace === op.namespace &&
    other.command.at(-1) === 'get' && other.pathFields.at(-1)?.name === `${field}Id` && limits(other.inputSchema, `/${field}Id`) === own);
  const pattern = isId ? undefined : idPattern(schemaAt(op.inputSchema, at, schemas), schemas);
  // Where a page starts is in the page before.
  if (['next', 'previous'].includes(flag ?? '') || !(isId || pattern)) {
    return undefined;
  }
  const told = operations.find((other) => other !== op && other.question && description.includes(`\`${route(other)}\``));
  if (told) {
    return told.command;
  }
  // One the route goes through is in the list it goes through: `agents/{agentId}/versions/{agentVersionId}`.
  const [inside, rest] = op.path.split(`/{${name}}`);
  const through = rest === undefined ? undefined : operations.find(({ path, command }) => path === inside && command.at(-1) === 'list');
  if (through) {
    return through.command;
  }
  const collection = plural(singular(selector(field)));
  const lists = operations.filter(({ namespace, command, question }) =>
    question && namespace === op.namespace && command.at(-1) === 'list' && command.at(-2) === collection);
  const list = lists.find(({ command }) => command.length === 3) ?? (lists.length === 1 ? lists[0] : undefined);
  if (list) {
    return list === op ? undefined : list.command;
  }
  const beside = operations.filter((other) => pattern && other.namespace === op.namespace && other.command.at(-1) === 'get' &&
    idPattern(schemaAt(other.inputSchema, `/${other.pathFields.at(-1)?.name}`, schemas), schemas) === pattern)
    .map(({ command }) => [...command.slice(0, -1), 'list'].join(' '));
  return operations.find((other) => other !== op && beside.includes(other.command.join(' ')))?.command;
};

/**
 * The public OpenAPI as the generators read it: every operation's prepared description (public name,
 * route, input fields, effect, permissions), checked so an incomplete operation never becomes a client
 * method. Only standard OpenAPI is read: Forge names each method from its `operationId`.
 */
export function preparePublicOpenApi(openapi: unknown): {
  document: JsonObject;
  operations: Operation[];
  /** Each operation's output schema by its type name, for the SDK's types only (not the CLI's). */
  outputs: JsonObject;
  version: string;
} {
  if (
    !object(openapi) ||
    openapi.openapi !== '3.1.0' ||
    !object(openapi.paths) ||
    !object(openapi.info) ||
    typeof openapi.info.version !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(openapi.info.version)
  ) {
    throw new Error('A bundled OpenAPI 3.1.0 document with a release version is required.');
  }
  assertLocalReferences(openapi);
  const document = withEncodings(openapi) as JsonObject;
  if (!object(document.components)) {
    document.components = {};
  }
  const components = document.components as JsonObject;
  if (!object(components.schemas)) {
    components.schemas = {};
  }
  const schemas = components.schemas as JsonObject;
  const recursive = reachesItself(schemas);
  const securityKinds = schemeKinds(components.securitySchemes);
  const operations: Operation[] = [];
  const outputs: JsonObject = {};
  const ids = new Set<string>();
  const skipped: string[] = [];
  const commands = new Set<string>();
  /** Each service's command word, and the one service that owns it. */
  const services = new Map<string, string>();
  for (const [path, item] of Object.entries(document.paths as JsonObject)) {
    if (!object(item) || '$ref' in item || !/^\/v1\/[a-z0-9-]+(?:\/[A-Za-z0-9_{}-]+)*$/.test(path)) {
      throw new Error(`Invalid public path: ${path}`);
    }
    for (const [method, raw] of Object.entries(item)) {
      if (
        method === 'parameters' ||
        method === 'summary' ||
        method === 'description' ||
        method.startsWith('x-')
      ) {
        continue;
      }
      if (!object(raw)) {
        throw new Error(`Unsupported method ${method} at ${path}`);
      }
      if (!(METHODS as readonly string[]).includes(method)) {
        skipped.push(`${String(raw.operationId)}: ${method.toUpperCase()} has no command yet`);
        continue;
      }
      const id = raw.operationId;
      // The API names every operation `<namespace>.<native id>`, and an integration
      // `integrations.<provider>.<native id>`. What is of all of them is `integrations.<native id>`. A native id may
      // say its resource (`agents.versions.list`), and then its path goes through it. Forge names each method from
      // it: its groups, then the method after the last dot.
      const { service: groups, resource, verb } = partsOf(typeof id === 'string' ? id : '');
      const namespace = groups.at(-1) ?? '';
      const isProvider = groups.length === 2;
      if (
        typeof id !== 'string' ||
        ![...resource, verb].every((name) => SEGMENT.test(name)) ||
        !SERVICE.test(namespace) ||
        ['catalog', 'connections', 'constructor', 'prototype', 'then', ...(isProvider ? ['integrations'] : [])].includes(namespace) ||
        !`${path.replaceAll(/\/\{[^}]+\}/g, '')}/`.startsWith(`/v1/${[...groups, ...resource.map(kebab)].join('/')}/`)
      ) {
        throw new Error(`Operation ${String(id)} has no valid public name.`);
      }
      if (ids.has(id)) {
        throw new Error(`Duplicate operation id ${id}`);
      }
      ids.add(id);
      try {
        const { allowUserSession, allowApiKey, scopes, scopeMatch } = permissions(id, raw.security, securityKinds);
        // OpenAPI marks no effect: the HTTP method says it.
        const effect = method === 'get' ? 'read' : method === 'delete' ? 'delete' : 'write';
        if (!object(raw.responses) || !Object.keys(raw.responses).some((s) => /^2\d\d$/.test(s))) {
          throw new Error(`${id}: missing response contract`);
        }
        const parameters = operationParameters(id, item.parameters, raw.parameters, components);
        const placeholders = [...path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
        const inPath = parameters.filter((parameter) => parameter.in === 'path').map(({ name }) => name);
        if (
          JSON.stringify(placeholders.toSorted()) !== JSON.stringify(inPath.toSorted()) ||
          parameters.some((parameter) => parameter.in === 'path' && parameter.required !== true)
        ) {
          throw new Unsupported(`${id}: the path template and its path parameters differ`);
        }
        const body = bodyKind(id, method, raw.requestBody);
        const query = Object.fromEntries(
          parameters
            .filter((parameter) => parameter.in === 'query')
            .map(({ name, style, schema }) => {
              const kind = scalarKind(schema, schemas, recursive) ??
                (style === 'deepObject' && holdsScalars(schema, schemas, recursive) ? 'deepObject' : null);
              if (!kind) {
                throw new Unsupported(`${id}: query parameter ${name} has no query representation`);
              }
              return [name, kind];
            })
        );
        const headers = Object.fromEntries(
          parameters.filter((parameter) => parameter.in === 'header').map(({ name, wire }) => [name, wire])
        );
        const input = inputSchema(id, parameters, body === 'file' ? undefined : raw.requestBody, schemas);
        if (!objectInput(input)) {
          throw new Error(`${id}: missing exact owner object input schema`);
        }
        if (!object(input.properties) && parameters.length) {
          throw new Error(`${id}: path and query inputs must be one object`);
        }
        const service = namespace.replaceAll('-', '');
        const previous = services.get(service);
        if (previous !== undefined && previous !== namespace) {
          throw new Error(`${id}: ${previous} and ${namespace} have a normalized SDK collision`);
        }
        services.set(service, namespace);
        const command = commandOf(id, path);
        if (commands.has(command.join(' '))) {
          throw new Error(`${id}: command collision`);
        }
        commands.add(command.join(' '));
        const required = Array.isArray(input.required) ? (input.required as string[]) : [];
        const question = effect === 'read' || asks(id, verb);
        const { fields, needs } = optionsFor(command, input, schemas, placeholders, question);
        if (body === 'file' && fields.some(({ flag }) => flag === 'file')) {
          throw new Error(`${id}: --file is the file it sends`);
        }
        const inputType = `${pascal(id)}Input`;
        if (inputType in schemas) {
          throw new Error(`${id}: generated input schema name collides with owner schema`);
        }
        schemas[inputType] = input;
        // The data of the success envelope ({ success, data, error, metadata }) is what a client returns.
        const success = Object.entries(raw.responses as JsonObject).find(([status]) =>
          /^2\d\d$/.test(status)
        )?.[1];
        const answers = object(success) && object(success.content) ? success.content : {};
        const content = answers['application/json'];
        const download = !content && BYTES in answers;
        const responseSchema = object(content) ? content.schema : undefined;
        // A success envelope ({ success, data, error, metadata }) returns its data; any other object is
        // the owner's bare answer, returned as it is.
        const enveloped = successData(responseSchema, schemas);
        const bareResponse = !enveloped && object(responseSchema);
        const data = download ? {} : enveloped ?? (bareResponse ? responseSchema : undefined);
        if (!data) {
          throw new Unsupported(`${id}: the success response names no data schema`);
        }
        const outputType = `${pascal(id)}Output`;
        if (outputType in schemas || outputType in outputs) {
          throw new Error(`${id}: generated output schema name collides with another schema`);
        }
        outputs[outputType] = data;
        operations.push({
          id,
          namespace,
          allowUserSession,
          bareResponse,
          allowApiKey,
          verb,
          method: method.toUpperCase() as Operation['method'],
          path,
          pathFields: placeholders.map((name) => {
            const { description } = parameters.find((parameter) => parameter.name === name)?.schema ?? {};
            return { name, label: selector(name), description: typeof description === 'string' ? description : '' };
          }),
          query,
          headers,
          body,
          download,
          command,
          fields,
          needs,
          inputSchema: input,
          inputType,
          inputOptional: object(input.properties) && required.length === 0,
          outputType,
          title: sentence(words(typeof raw.summary === 'string' ? raw.summary : id, TITLE, `${id}: summary`), verb, method),
          description: words(
            typeof raw.description === 'string' ? raw.description : '',
            DESCRIPTION,
            `${id}: description`
          ),
          effect,
          question,
          outcome: question ? null : outcome(id, verb),
          inspect: null,
          listing: question ? listing(verb, input, data, schemas) : { items: null, after: null },
          scopes,
          scopeMatch,
        });
      } catch (error) {
        if (!(error instanceof Unsupported)) {
          throw error;
        }
        ids.delete(id);
        skipped.push(error.message);
      }
    }
  }
  if (!operations.length) {
    throw new Error('The public OpenAPI has no operation.');
  }
  if (skipped.length) {
    console.warn(`No command yet for ${skipped.length} operations:\n  ${skipped.toSorted().join('\n  ')}`);
  }
  // Which command shows a change is known once every command is.
  for (const op of operations) {
    op.inspect = op.outcome ? inspection(op, operations, outputs[op.outputType], schemas) : null;
    // What only a task does is started, and the task says when it is done.
    if (op.inspect?.command.at(-2) === 'tasks' && !op.command.includes('tasks')) {
      op.outcome = 'started';
    }
    const say = translator(op, operations);
    op.description = say(op.description);
    for (const field of [...op.pathFields, ...op.fields]) {
      const from = source(op, field, operations, schemas);
      Object.assign(field, { description: say(field.description) }, from ? { from } : {});
    }
  }
  // Structural checks above establish the boundary; no schema dialect conversion is performed.
  return {
    document,
    operations: operations.toSorted((a, b) => a.id.localeCompare(b.id)),
    outputs,
    version: openapi.info.version,
  };
}
