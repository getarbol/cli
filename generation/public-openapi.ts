import { kebab, queryKind } from './projection';
import type { QueryKind } from './projection';

import { reachesItself } from './references';
import { object, objectInput } from './json';
import type { JsonObject } from './json';

export type { JsonObject };
export type { QueryKind };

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
export interface InputField {
  name: string;
  flag: string;
  kind: QueryKind;
  required: boolean;
  description: string;
}
export interface Operation {
  /** The public name Uva declares, `<namespace>.<native id>`: `agenda.listAppointments`. */
  id: string;
  namespace: string;
  allowUserSession: boolean;
  allowApiKey: boolean;
  /** The success response is the owner's own object, not the `{ success, data, error, metadata }` envelope. */
  bareResponse: boolean;
  verb: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  /** The input field carried in the path. */
  pathField: string | null;
  /** GET: every other input field and its query representation. Other methods send one JSON body. */
  query: Record<string, QueryKind> | null;
  command: string[];
  /** Top-level scalar and list fields the CLI accepts as flags. */
  fields: InputField[];
  inputSchema: JsonObject;
  inputType: string;
  inputOptional: boolean;
  /** The named type of the data a successful call returns (the response envelope's `data`). */
  outputType: string;
  title: string;
  description: string;
  effect: 'read' | 'write' | 'delete';
  scopes: string[];
  scopeMatch: 'any' | 'all';
}
const METHODS = ['get', 'post', 'patch', 'delete'] as const;

/**
 * How a POST that only asks is named: a lookup or a search whose question travels in the body, such as a patient's
 * document, which must not be in a URL. The agents' connector reads the same names (project-arbol-mcp, src/catalog.ts).
 */
const ASKS = /^(?:ask|find|get|list|lookup|search)(?=[A-Z])/;
/** POSTs that only ask although their name or their permission does not say it. Each was checked in its service. */
const ALSO_ASK: ReadonlySet<string> = new Set([
  'agenda.listAgentPatientAppointments',
  'integrations.oficlinic.exportRipsPeriod',
  'integrations.sura.prepareAppointment',
  'manglar.mapCodes',
  'manglar.runSavedQuery',
  'manglar.runSql',
]);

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

/** A body field the CLI can take as a flag: a scalar or a list of strings, else none (Maximus' rule). */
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

/**
 * What an operation does to the data. OpenAPI has no word for it, so the method says it, except for a POST that only
 * asks. New operations arrive with no review: a name that asks is not enough, a permission to read must be too. Any
 * other POST is taken for a change.
 */
function effectOf(
  id: string,
  verb: string,
  method: string,
  { scopes, scopeMatch }: Pick<Operation, 'scopes' | 'scopeMatch'>
): Operation['effect'] {
  if (method === 'get') {
    return 'read';
  }
  if (method === 'delete') {
    return 'delete';
  }
  const reads = (scope: string) => scope.endsWith(':read');
  const readingIsEnough = scopeMatch === 'all' ? scopes.every(reads) : scopes.some(reads);
  return method === 'post' && (ALSO_ASK.has(id) || (ASKS.test(verb) && readingIsEnough)) ? 'read' : 'write';
}

interface Parameter {
  name: string;
  in: 'path' | 'query' | 'header';
  required: boolean;
  schema: JsonObject;
}

/** The SDK takes the idempotency key of a write as this input field and sends it as the header. */
const IDEMPOTENCY_HEADER = 'idempotency-key';
const IDEMPOTENCY_FIELD = 'idempotencyKey';

/**
 * An operation's parameters, the path item's first, each resolved and with its description on its
 * schema, where a client reads it. Headers other than `Idempotency-Key` and cookies are refused.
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
      // Only the idempotency key is bound; other headers (file uploads' content type, file name…) are not
      // sent by the CLI yet.
      if (parameter.in === 'header' && parameter.name.toLowerCase() !== IDEMPOTENCY_HEADER) {
        continue;
      }
      const schema =
        typeof parameter.description === 'string' && parameter.schema.description === undefined
          ? { ...parameter.schema, description: parameter.description }
          : parameter.schema;
      byKey.set(`${String(parameter.in)}:${parameter.name}`, {
        name: parameter.in === 'header' ? IDEMPOTENCY_FIELD : parameter.name,
        in: parameter.in as Parameter['in'],
        required: parameter.required === true,
        schema,
      });
    }
  }
  return [...byKey.values()];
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
 * The one object a client takes for an operation: its JSON request body's fields (each branch of a
 * union keeps its own) with the path, query and idempotency parameters added.
 */
function inputSchema(
  id: string,
  method: string,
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
  const content = object(requestBody) && object(requestBody.content) ? requestBody.content : undefined;
  const json = content && object(content['application/json']) ? content['application/json'] : undefined;
  if (method === 'get' || !content || Object.keys(content).length !== 1 || !json) {
    throw new Unsupported(`${id}: a request body must be one application/json schema, and a GET has none`);
  }
  const body = dereference(json.schema, components);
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
    return {
      ...rest,
      properties: { ...schema.properties, ...properties },
      ...(all.length ? { required: all } : {}),
    };
  };
  if (object(body) && body.type === undefined && (Array.isArray(body.anyOf) || Array.isArray(body.oneOf))) {
    const key = Array.isArray(body.anyOf) ? 'anyOf' : 'oneOf';
    return { ...body, [key]: (body[key] as unknown[]).map(branch) };
  }
  return branch(body);
}

/**
 * The public OpenAPI as the generators read it: every operation's prepared description (public name,
 * route, input fields, effect, permissions), checked so an incomplete operation never becomes a client
 * method. Only standard OpenAPI is read: Forge names each method from its `operationId`.
 */
export function preparePublicOpenApi(source: unknown): {
  document: JsonObject;
  operations: Operation[];
  /** Each operation's output schema by its type name, for the SDK's types only (not the CLI's). */
  outputs: JsonObject;
  version: string;
} {
  if (
    !object(source) ||
    source.openapi !== '3.1.0' ||
    !object(source.paths) ||
    !object(source.info) ||
    typeof source.info.version !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(source.info.version)
  ) {
    throw new Error('A bundled OpenAPI 3.1.0 document with a release version is required.');
  }
  assertLocalReferences(source);
  const document = structuredClone(source);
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
      // Uva names every operation `<namespace>.<native id>`, and an integration
      // `integrations.<provider>.<native id>`. Forge names each method from it: its groups, then the
      // method after the last dot.
      const parts = typeof id === 'string' ? id.split('.') : [];
      const verb = parts.pop() ?? '';
      const groups = parts;
      const integration = groups[0] === 'integrations';
      if (typeof id !== 'string' || groups.length !== (integration ? 2 : 1) || !SEGMENT.test(verb)) {
        throw new Error(`Operation ${String(id)} has no valid public name.`);
      }
      const namespace: string = integration ? groups[1] : groups[0];
      if (
        !SERVICE.test(namespace) ||
        ['integrations','catalog','connections','constructor','prototype','then'].includes(namespace) ||
        !path.startsWith(`/v1/${groups.join('/')}/`)
      ) {
        throw new Error(`Operation ${id} has no valid public name.`);
      }
      if (ids.has(id)) {
        throw new Error(`Duplicate operation id ${id}`);
      }
      ids.add(id);
      try {
        const { allowUserSession, allowApiKey, scopes, scopeMatch } = permissions(id, raw.security, securityKinds);
        const effect = effectOf(id, verb, method, { scopes, scopeMatch });
        if (!object(raw.responses) || !Object.keys(raw.responses).some((s) => /^2\d\d$/.test(s))) {
          throw new Error(`${id}: missing response contract`);
        }
        const parameters = operationParameters(id, item.parameters, raw.parameters, components);
        const placeholders = [...path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
        const inPath = parameters.filter((parameter) => parameter.in === 'path').map(({ name }) => name);
        if (
          placeholders.length > 1 ||
          JSON.stringify(placeholders) !== JSON.stringify(inPath) ||
          parameters.some((parameter) => parameter.in === 'path' && parameter.required !== true)
        ) {
          throw new Unsupported(`${id}: the path template and its path parameters differ`);
        }
        const pathField = placeholders[0] ?? null;
        const inQuery = parameters.filter((parameter) => parameter.in === 'query');
        if (method !== 'get' && inQuery.length) {
          throw new Unsupported(`${id}: only a GET takes query parameters; other methods send one JSON body`);
        }
        const query: Record<string, QueryKind> | null =
          method === 'get'
            ? Object.fromEntries(
                inQuery.map(({ name, schema }) => {
                  const kind = scalarKind(schema, schemas, recursive);
                  if (!kind) {
                    throw new Unsupported(`${id}: query parameter ${name} has no query representation`);
                  }
                  return [name, kind];
                })
              )
            : null;
        const input = inputSchema(id, method, parameters, raw.requestBody, schemas);
        if (!objectInput(input)) {
          throw new Error(`${id}: missing exact owner object input schema`);
        }
        if (!object(input.properties) && (pathField || method === 'get')) {
          throw new Error(`${id}: path and query inputs must be one object`);
        }
        const service = namespace.replaceAll('-', '');
        const previous = services.get(service);
        if (previous !== undefined && previous !== namespace) {
          throw new Error(`${id}: ${previous} and ${namespace} have a normalized SDK collision`);
        }
        services.set(service, namespace);
        const command = id.split('.').map(kebab);
        if (commands.has(command.join(' '))) {
          throw new Error(`${id}: command collision`);
        }
        commands.add(command.join(' '));
        const required = Array.isArray(input.required) ? (input.required as string[]) : [];
        // A union travels as one JSON body. Branch-specific scalar flags would lose its constraints.
        const properties = object(input.properties) ? input.properties : {};
        const fields: InputField[] = Object.entries(
          query ??
            Object.fromEntries(
              Object.keys(properties).flatMap((field) => {
                const kind = scalarKind(properties[field], schemas, recursive);
                return kind ? [[field, kind]] : [];
              })
            )
        )
          .filter(([field]) => field !== pathField)
          .map(([field, kind]) => ({
            name: field,
            flag: kebab(field),
            kind: kind as QueryKind,
            required: required.includes(field),
            description:
              object(properties[field]) && typeof (properties[field] as JsonObject).description === 'string'
                ? String((properties[field] as JsonObject).description)
                : '',
          }));
        if (fields.some(({flag}) => flag === 'api-key-stdin')) {
          throw new Error(`${id}: an input flag would consume the WorkOS credential`);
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
        const content =
          object(success) && object(success.content) ? success.content['application/json'] : undefined;
        const responseSchema = object(content) ? content.schema : undefined;
        // A success envelope ({ success, data, error, metadata }) returns its data; any other object is
        // the owner's bare answer, returned as it is.
        const enveloped = successData(responseSchema, schemas);
        const bareResponse = !enveloped && object(responseSchema);
        const data = enveloped ?? (bareResponse ? responseSchema : undefined);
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
          pathField,
          query,
          command,
          fields,
          inputSchema: input,
          inputType,
          inputOptional: object(input.properties) && required.length === 0,
          outputType,
          title: words(typeof raw.summary === 'string' ? raw.summary : id, TITLE, `${id}: summary`),
          description: words(
            typeof raw.description === 'string' ? raw.description : '',
            DESCRIPTION,
            `${id}: description`
          ),
          effect,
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
  // Structural checks above establish the boundary; no schema dialect conversion is performed.
  return {
    document,
    operations: operations.toSorted((a, b) => a.id.localeCompare(b.id)),
    outputs,
    version: source.info.version,
  };
}
