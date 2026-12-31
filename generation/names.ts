import { kebab } from './projection';

/**
 * How an operation is spelled in the terminal, from its route and its `operationId` alone:
 *
 *   GET  /v1/saman/agents/{agentId}/versions          saman.agents.versions.list        saman agents versions list <agent>
 *   GET  /v1/caoba/appointments/{appointmentId}       caoba.appointments.get            caoba appointments get <appointment>
 *   GET  /v1/integrations/oficlinic/payers            integrations.oficlinic.listPayers oficlinic payers list
 *   GET  /v1/integrations/sura/services               integrations.sura.services.list   sura services list
 *
 * An `operationId` that names its resource is the command, with what it reads or writes as a word of its own:
 * `amate.embed.getDraft` is `amate embed draft get`. In any other the groups are the route's collections, so a
 * command is found where its resource is, and the action is the word the API uses for it: the route's own when it
 * names one, else the first of the `operationId`.
 */

/** The words a route's last segment starts with when it is an action and not a collection. */
const ACTIONS: ReadonlySet<string> = new Set([
  'activate', 'add', 'archive', 'authorize', 'cancel', 'change', 'complete', 'connect', 'continue', 'count',
  'download', 'draft', 'export', 'fill', 'find', 'finish', 'import', 'join', 'lookup', 'merge', 'process',
  'promote', 'publish', 'rebase', 'renew', 'reschedule', 'restore', 'retry', 'rewrite', 'run', 'search',
  'send', 'start', 'stop', 'submit', 'validate', 'verify', 'withdraw',
]);

const firstWord = (text: string) => text.split(/-|(?=[A-Z])/)[0];
/** What is done to any resource alike, and the resource when it is said with it: `getDraft`. */
const PLAIN = /^(create|delete|get|list|update)([A-Z].*)$/;
const isParameter = (segment: string) => segment.startsWith('{');

/**
 * What an `operationId` names: the service, the resource when it says one, and what is done to it.
 * `saman.agents.versions.list` is of `saman`, about `agents versions`; an integration's starts with
 * `integrations.<provider>`.
 */
export const partsOf = (id: string): { service: string[]; resource: string[]; verb: string } => {
  const groups = id.split('.');
  const verb = groups.pop() ?? '';
  const service = groups.slice(0, groups[0] === 'integrations' ? 2 : 1);
  return { service, resource: groups.slice(service.length), verb };
};

export const commandOf = (id: string, path: string): string[] => {
  const { service, resource, verb } = partsOf(id);
  // An integration is named by itself: `sura`, and not `integrations sura`.
  const named = service.length > 1 ? service.slice(1) : service;
  if (resource.length) {
    const [, action, held] = PLAIN.exec(verb) ?? [];
    const done = held ? [held.charAt(0).toLowerCase() + held.slice(1), action] : [verb];
    return [...named, ...[...resource, ...done].map(kebab)];
  }
  // `/v1/<service>/…`, or `/v1/integrations/<provider>/…`.
  const segments = path.split('/').slice(2 + service.length).filter((segment) => !isParameter(segment));
  const last = segments.at(-1) ?? '';
  const own = ACTIONS.has(firstWord(last)) || last === firstWord(verb) ? last : undefined;
  const [groups, action] = own ? [segments.slice(0, -1), own] : [segments, firstWord(verb)];
  // Nothing can be called inside a command: `patients/import/preview` is `preview-import`, beside `import`.
  const held = groups.at(-1) ?? '';
  return ACTIONS.has(held) ? [...named, ...groups.slice(0, -1), `${action}-${held}`] : [...named, ...groups, action];
};

/** One of a collection: `agents` is `agent`, `queries` is `query`. */
export const singular = (word: string) =>
  word.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1');

export const plural = (word: string) =>
  /[^aeiou]y$/.test(word) ? word.replace(/y$/, 'ies') : /(s|x|ch|sh)$/.test(word) ? `${word}es` : `${word}s`;

/** What a field that identifies something is called: `agentId` is the `agent`, `resourceIds` the `resources`. */
export const selector = (field: string) => {
  const name = kebab(field);
  return name.endsWith('-ids') ? plural(name.slice(0, -4)) : name.replace(/-id$/, '');
};

/** A concept that has one option in every command, whatever its field is called. */
const STANDARD: Readonly<Record<string, string>> = {
  cursor: 'next', page: 'next', startingAfter: 'next', endingBefore: 'previous', q: 'query', search: 'query',
};
/** The range of time a question is about, which every command asks for alike. */
const RANGE: Readonly<Record<string, string>> = { from: 'since', to: 'until', startDate: 'since', endDate: 'until' };

/** The options any command may take (src/cli/mod.rs). No field may take their place. */
export const OWN_OPTIONS: ReadonlySet<string> = new Set([
  'all', 'api-key-stdin', 'cwd', 'data', 'debug', 'dry-run', 'environment', 'fields', 'force', 'help', 'input',
  'json', 'no-color', 'non-interactive', 'organization', 'output', 'profile', 'timeout', 'version', 'yes',
]);

/**
 * Each field's option. An id drops its suffix (`--agent`), unless another field has that name. A field called
 * as an option of every command is named with its resource: `--template-version`. `times` are the fields a
 * question takes that say when.
 */
export const optionsOf = (
  command: readonly string[],
  fields: readonly string[],
  times: readonly string[] = []
): Map<string, string> => {
  const resource = singular(command.at(-2) ?? '');
  const free = (option: string, taken: readonly string[]) => !OWN_OPTIONS.has(option) && !taken.includes(option);
  const plain = fields.map(kebab);
  return fields.reduce((options, field) => {
    const others = [...options.values(), ...plain.filter((name) => name !== kebab(field))];
    // `endDate` ends a range only beside its `startDate`.
    const range = times.includes(field) && (field !== 'endDate' || fields.includes('startDate')) && RANGE[field];
    const candidates = [range, STANDARD[field], selector(field), kebab(field), `${resource}-${kebab(field)}`];
    const option = candidates.find((candidate) => candidate && free(candidate, others));
    if (!option) {
      throw new Error(`${command.join(' ')}: no free option for ${field}`);
    }
    return options.set(field, option);
  }, new Map<string, string>());
};
