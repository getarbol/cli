import { object } from './json';
import type { JsonObject } from './json';
import { partsOf, singular } from './names';
import { kebab } from './projection';
import type { Operation } from './public-openapi';

/** The command that shows a change: its words, and the input fields it takes as arguments. */
export interface Inspection {
  command: string[];
  pathFields: string[];
  /** Words after its arguments, when it shows the change only if it is asked to: `--expand messages`. */
  options: string[];
  /** The changed resource (`appointment`): an answer's `id` is its id. */
  resource: string;
  /** The command that lists what there is, for a change whose id nobody knows. */
  list: string[] | null;
}

/** What a change did, by the first word of its operation. A question changes nothing and has no outcome. */
const OUTCOMES: Readonly<Record<string, string | null>> = {
  add: 'added', assign: 'assigned', authorize: 'authorized', book: 'booked', cancel: 'canceled', close: 'closed', complete: 'completed',
  connect: 'connected', continue: 'continued', correct: 'corrected', create: 'created', delete: 'deleted',
  fill: 'filled', finish: 'finished', import: 'imported', initialize: 'initialized', merge: 'merged', pause: 'paused', place: 'placed',
  process: 'processed', promote: 'promoted', publish: 'published', rebase: 'rebased', record: 'recorded',
  renew: 'renewed', replace: 'replaced', reschedule: 'rescheduled', restore: 'restored', resume: 'resumed', retry: 'retried',
  rewrite: 'rewritten', save: 'saved', send: 'sent', stage: 'staged', start: 'started', submit: 'submitted',
  take: 'taken', update: 'updated', upload: 'uploaded', validate: 'validated', verify: 'verified',
  withdraw: 'withdrawn', make: 'made', activate: 'activated', answer: 'answered', approve: 'approved', archive: 'archived',
  change: 'updated', confirm: 'confirmed', deactivate: 'deactivated', end: 'ended', issue: 'issued', join: 'added',
  overbook: 'booked', register: 'registered', release: 'released', remove: 'removed', reopen: 'reopened', resend: 'resent',
  resolve: 'resolved', retire: 'retired', review: 'reviewed', revoke: 'revoked', sign: 'signed', sync: 'synced', void: 'voided',
  ask: null, dictate: null, discover: null, draft: null, due: null, export: null, find: null, get: null, list: null, lookup: null,
  map: null, member: null, prepare: null, read: null, run: null, scan: null, search: null, speak: null, translate: null,
};

/** What only asks, though its word may be a change anywhere else: `queries.complete` asks which attentions are not. */
const QUESTIONS: ReadonlySet<string> = new Set(['manglar.queries.complete', 'manglar.queries.open', 'manglar.sql.batch']);

const words = (verb: string) => verb.split(/(?=[A-Z])/);

/** Whether an operation only answers, whatever its method: a lookup is a POST so that no URL holds a document. */
export const asks = (id: string, verb: string): boolean => QUESTIONS.has(id) || OUTCOMES[words(verb)[0]] === null;

/** `created` for `createAppointment`. A word this list does not know makes no claim, and says so here. */
export const outcome = (id: string, verb: string): string | null => {
  const known = OUTCOMES[words(verb)[0]];
  if (known === undefined) {
    console.warn(`${id}: generation/results.ts does not know what it does; its result names no outcome`);
  }
  return known ?? null;
};

/** What an id looks like, by its pattern: `^job_…`. */
const patternOf = (schema: unknown, schemas: JsonObject): string | undefined => {
  const { pattern } = plain(schema, schemas);
  return typeof pattern === 'string' ? pattern : undefined;
};
/** What the id a field takes looks like, or each of its ids. None when it takes anything else. */
export const idPattern = (schema: unknown, schemas: JsonObject): string | undefined => {
  const value = plain(schema, schemas);
  const pattern = patternOf(value.type === 'array' ? value.items : value, schemas);
  return pattern && /^\^(?:\(\?:)?[a-z]+_/.test(pattern) ? pattern : undefined;
};
/** What a text may be, its length and its pattern. None when it may be anything. */
export const limitsOf = (schema: unknown, schemas: JsonObject): string | undefined => {
  const { type, minLength, maxLength, pattern } = plain(schema, schemas);
  return type === 'string' && (maxLength || pattern) ? JSON.stringify([minLength, maxLength, pattern]) : undefined;
};
const idOf = ({ pathFields, inputSchema }: Operation, schemas: JsonObject) => {
  const name = pathFields.at(-1)?.name;
  return name && object(inputSchema.properties) ? patternOf(inputSchema.properties[name], schemas) : undefined;
};

/**
 * The command that shows what a change left: the resource's `get`, else its `list`, else the `get` of what
 * holds it. What was deleted is only missing from the list. When the answer's id is of something else, such as the
 * task that does it, it is the `get` of that.
 */
export const inspection = (
  op: Operation,
  operations: readonly Operation[],
  answer: unknown,
  schemas: JsonObject
): Inspection | null => {
  const groups = op.command.slice(0, -1);
  const actions = op.outcome === 'deleted' ? ['list'] : ['get', 'list'];
  const service = partsOf(op.id).service.length;
  const named = (action: string) =>
    groups.slice(service).map((_group, up) => [...groups.slice(0, groups.length - up), action].join(' '));
  const find = (names: string[]) => names
    .map((name) => operations.find((other) => other.command.join(' ') === name))
    // One that cannot run without an option shows nothing by itself.
    .find((other) => other && other.effect === 'read' && !other.download && other.needs.every((need) => !need.length));
  const own = find(groups.slice(service).flatMap((_group, up) =>
    actions.map((action) => [...groups.slice(0, groups.length - up), action].join(' '))));
  const [id] = fieldsOf(answer, schemas).id ?? [];
  const pattern = patternOf(id, schemas);
  const other = pattern && own?.command.at(-1) === 'get' && idOf(own, schemas) !== pattern
    ? operations.find((it) => it.namespace === op.namespace && it.command.at(-1) === 'get' && idOf(it, schemas) === pattern)
    : undefined;
  const found = other ?? own;
  if (!found) {
    return null;
  }
  const noun = singular(found.command.at(-2) ?? '');
  // `sendMessage` in a conversation is seen with its messages.
  const changed = kebab(words(op.verb).slice(1).join('')).replace(/^-/, '');
  const expand = found.fields.find(({ name }) => name === 'expand');
  const expands = [...(expand?.choices ?? []).map(String), ...(expand?.description.match(/(?<=`)[a-z-]+(?=`)/g) ?? [])];
  const expanded = expands.find((choice) => singular(choice) === changed);
  return {
    command: found.command,
    pathFields: found.pathFields.map(({ name }) => name),
    options: expanded ? ['--expand', expanded] : [],
    resource: noun.replaceAll(/-([a-z])/g, (_all, letter: string) => letter.toUpperCase()),
    list: find([[...found.command.slice(0, -1), 'list'].join(' '), ...named('list')])?.command ?? null,
  };
};

/** The ways a page says that there are more, and the field that asks for them. */
const PAGES = [['pageInfo', 'cursor'], ['hasMore', 'startingAfter'], ['hasMore', 'page']] as const;

/** An answer that is a list: the field that holds its items, and the input field that says where a page starts. */
export interface Listing {
  items: string | null;
  after: string | null;
}

/** The fields a schema declares, through references and in every branch of a union, each with all it may be. */
export const fieldsOf = (schema: unknown, schemas: JsonObject, depth = 0): Record<string, unknown[]> => {
  if (!object(schema) || depth > 16) {
    return {};
  }
  const name = typeof schema.$ref === 'string' ? schema.$ref.split('/').at(-1) : undefined;
  const branches = [schema.allOf, schema.anyOf, schema.oneOf].flatMap((list) => (Array.isArray(list) ? list : []));
  const own = Object.entries(object(schema.properties) ? schema.properties : {}).map(([key, value]) => [key, [value]] as const);
  const inherited = [...(name ? [schemas[name]] : []), ...branches].flatMap((branch) =>
    Object.entries(fieldsOf(branch, schemas, depth + 1))
  );
  return [...inherited, ...own].reduce<Record<string, unknown[]>>(
    (fields, [key, values]) => ({ ...fields, [key]: [...(fields[key] ?? []), ...values] }),
    {}
  );
};

/** A schema behind its references and without the `null` it may also be. */
const plain = (schema: unknown, schemas: JsonObject, depth = 0): JsonObject => {
  if (!object(schema) || depth > 16) {
    return {};
  }
  if (typeof schema.$ref === 'string') {
    return plain(schemas[schema.$ref.split('/').at(-1) ?? ''], schemas, depth + 1);
  }
  const branches = [schema.anyOf, schema.oneOf].flatMap((list) => (Array.isArray(list) ? list : []));
  const values = branches.filter((branch) => !(object(branch) && branch.type === 'null'));
  return values.length === 1 ? plain(values[0], schemas, depth + 1) : schema;
};

const isArray = (schema: unknown, schemas: JsonObject) => plain(schema, schemas).type === 'array';

/** Whether a value fits on one line: a scalar, or a list of them. */
const isFlat = (schema: unknown, schemas: JsonObject, depth = 0): boolean => {
  const value = plain(schema, schemas);
  const branches = [value.anyOf, value.oneOf].flatMap((list) => (Array.isArray(list) ? list : []));
  if (depth > 8 || object(value.properties) || value.type === 'object') {
    return false;
  }
  if (branches.length) {
    return branches.every((branch) => isFlat(branch, schemas, depth + 1));
  }
  return value.type === 'array'
    ? plain(value.items, schemas).type !== 'array' && isFlat(value.items, schemas, depth + 1)
    : ['type', 'const', 'enum'].some((key) => key in value);
};

/**
 * Where a list's items are. A page holds them in `data`. The next one starts after the `cursor` its `pageInfo`
 * gives, at the `page` its `nextPage` gives or, when it only says that there are more, after its last item
 * (`startingAfter`). Any other answer is a list when that is all it has beside plain values, or when the operation is
 * named after it (`searchSlots` has `slots` and `dates`). `get` reads one resource, whatever it holds.
 */
export const listing = (verb: string, input: unknown, output: unknown, schemas: JsonObject): Listing => {
  const answer = fieldsOf(output, schemas);
  const asked = fieldsOf(input, schemas);
  const [, after = null] = PAGES.find(([told, start]) => told in answer && start in asked) ?? [];
  const names = Object.keys(answer).filter((field) => !PAGES.some(([told]) => told === field));
  const lists = names.filter((field) => answer[field].some((value) => isArray(value, schemas)));
  const structures = names.filter((field) => !answer[field].every((value) => isFlat(value, schemas)));
  if (after) {
    return { items: lists.includes('data') ? 'data' : (lists[0] ?? null), after };
  }
  const isCollection = /^(?:find|list|search)(?![a-z])/.test(verb);
  const only = structures.length ? structures : isCollection ? lists : [];
  const named = lists.find((field) => verb.toLowerCase().endsWith(field.toLowerCase()));
  const [items] = only.length === 1 ? only : isCollection && named && structures.every((it) => lists.includes(it)) ? [named] : [];
  const isList = lists.includes(items ?? '') && (!/^get(?![a-z])/.test(verb) || ['data', 'rows'].includes(items ?? ''));
  return { items: isList ? (items ?? null) : null, after };
};
