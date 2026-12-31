/**
 * The options that fill a command's input. Every field has one, or several when it holds more than a value: one for
 * each field of an object (`--patient-identity-name`) and each part of a message (`--text`), and one for a file (`--file`), a
 * list, or the entries of a map (`--variables city=Cali`). What is deeper, such as a list of objects, is JSON.
 */
import { canonical, object } from './json';
import type { JsonObject } from './json';
import { optionsOf, selector } from './names';
import { kebab } from './projection';

export type Scalar = 'string' | 'integer' | 'number' | 'boolean' | 'any';
type Value = string | number | boolean;

export interface InputField {
  /** Its names in the input: `patient.documentNumber`. */
  name: string;
  /** Where its value goes, as a JSON Pointer: `/patient/documentNumber`. A `-` is a new item of a list. */
  at: string;
  /** What that new item holds besides: `{ type: 'text' }`. */
  item?: JsonObject;
  flag: string;
  kind: Scalar | 'list' | 'map' | 'file' | 'json';
  /** What each item of a list, or each value of a map, is. */
  of?: Scalar;
  /** What a JSON value looks like: `[{kind, from, to, date?}]`. */
  shape?: string;
  required: boolean;
  description: string;
  /** `date-time`, `date`, `email`…, when its schema says so, and `moment` for what may be a day or an instant. */
  format?: string;
  /** A credential: read from a pipe, never typed in the command. */
  secret?: boolean;
  /** It takes `null`, which only the JSON can say. */
  nullable?: boolean;
  choices?: Value[];
  /** The API takes its list as one text, with commas. */
  joined?: boolean;
  default?: Value | Value[];
  /** The command that lists what an id names. */
  from?: string[];
}

/** An option a command cannot do without, and its value when it can only be one. */
export interface Need {
  flag: string;
  value?: Value;
}

interface Property {
  name: string;
  schema: JsonObject;
  required: boolean;
}

// ------------------------------------------------------------------------------------------- reading a schema

const component = (schema: JsonObject, schemas: JsonObject): unknown =>
  typeof schema.$ref === 'string' ? schemas[schema.$ref.split('/').at(-1) ?? ''] : undefined;

const objects = (value: unknown): JsonObject[] => (Array.isArray(value) ? value.filter(object) : []);

/** Every way a value may be, through references and unions, and never `null`. */
const waysOf = (schema: unknown, schemas: JsonObject, depth = 0): JsonObject[] => {
  if (!object(schema) || depth > 16) {
    return [];
  }
  if (typeof schema.$ref === 'string') {
    return waysOf(component(schema, schemas), schemas, depth + 1);
  }
  const branches = [...objects(schema.anyOf), ...objects(schema.oneOf)];
  return branches.length
    ? branches.flatMap((branch) => waysOf(branch, schemas, depth + 1))
    : schema.type === 'null' ? [] : [schema];
};

/** Whether `null` is one of the ways. */
const takesNull = (schema: unknown, schemas: JsonObject, depth = 0): boolean =>
  object(schema) && depth < 16 &&
  (schema.type === 'null' || takesNull(component(schema, schemas), schemas, depth + 1) ||
    [...objects(schema.anyOf), ...objects(schema.oneOf)].some((branch) => takesNull(branch, schemas, depth + 1)));

/** The closed list of values every way keeps to; none when one of them takes anything else. */
const valuesOf = (ways: readonly JsonObject[]): Value[] => {
  const lists = ways.map((way) => ('const' in way ? [way.const] : Array.isArray(way.enum) ? way.enum : []));
  return lists.every((list) => list.length) ? ([...new Set(lists.flat())] as Value[]) : [];
};

const scalarOf = (ways: readonly JsonObject[]): Scalar | undefined => {
  const types = ways.map((way) => String(way.type ?? typeof valuesOf([way])[0]));
  const known = types.length > 0 && types.every((type) => ['string', 'integer', 'number', 'boolean'].includes(type));
  return known ? (types.every((type) => type === types[0]) ? (types[0] as Scalar) : 'any') : undefined;
};

/**
 * What a text holds, by its `format` or, when it has none, by a pattern that only a calendar day matches, or by its
 * examples when they are a day and an instant: it takes either, and that is a `moment`.
 */
const formatOf = (way: JsonObject): string | undefined => {
  const matches = (text: string) => typeof way.pattern === 'string' && new RegExp(way.pattern).test(text);
  const isDay = matches('2026-12-23') && !matches('2026-12') && !matches('20261223');
  const examples = Array.isArray(way.examples) ? way.examples.map(String) : [];
  const isMoment = [/^\d{4}-\d\d-\d\d$/, /^\d{4}-\d\d-\d\dT/].every((form) => examples.some((example) => form.test(example)));
  return typeof way.format === 'string' ? way.format : isDay ? 'date' : isMoment ? 'moment' : undefined;
};

const TIMES: readonly (string | undefined)[] = ['date', 'date-time', 'moment'];

/** The same for a value that may be several things: a day or an instant is a `moment`. */
const formatIn = (ways: readonly JsonObject[]): string | undefined => {
  const formats = [...new Set(ways.map(formatOf))];
  return formats.length > 1 && formats.every((format) => TIMES.includes(format)) ? 'moment'
    : ways.length === 1 ? formats[0] : undefined;
};

const described = (schema: unknown): string =>
  object(schema) && typeof schema.description === 'string' ? schema.description : '';

/** What a schema says of itself. What it says of one of several values is not about them all. */
const descriptionOf = (schema: JsonObject, schemas: JsonObject): string => {
  const ways = waysOf(schema, schemas);
  return [schema, component(schema, schemas), ...(ways.length === 1 ? ways : [])].map(described).find(Boolean) ?? '';
};

/** Whether a field says when: an instant, a day, or a text described as one. */
const isTime = (schema: JsonObject, schemas: JsonObject): boolean => {
  const ways = waysOf(schema, schemas);
  return (
    scalarOf(ways) === 'string' &&
    (TIMES.includes(formatIn(ways)) || (ways.length === 1 && /\b(?:date|day|instant|month)\b/i.test(described(schema))))
  );
};

/** An input's properties: each with all that any branch of a union says of it, and whether every one asks for it. */
const propertiesOf = (branches: readonly JsonObject[]): Property[] => {
  const names = [...new Set(branches.flatMap((branch) => Object.keys((branch.properties ?? {}) as JsonObject)))];
  return names.map((name) => {
    const all = branches.flatMap((branch): JsonObject[] => objects([(branch.properties as JsonObject)[name]]));
    const distinct = all.filter((one, at) => all.findIndex((other) => canonical(other) === canonical(one)) === at);
    return {
      name,
      schema: distinct.length === 1 ? distinct[0] : { description: descriptionOf(distinct[0], {}), anyOf: distinct },
      required: branches.every((branch) => Array.isArray(branch.required) && branch.required.includes(name)),
    };
  });
};

/**
 * The bounds of a range, such as `startedAt`. Those that count what they name are, in a question about one range of
 * time, the two options every question about a range of time has.
 */
const BOUNDS: Readonly<Record<string, string | null>> = { gt: null, gte: 'since', lt: null, lte: 'until' };
/** When a record was written, and not when what it tells happens. */
const WRITTEN: readonly string[] = ['createdAt', 'updatedAt'];

/** The bounds an object has when it is a range, and none when it is anything else. */
const boundsOf = (schema: JsonObject, schemas: JsonObject): Property[] => {
  const ways = waysOf(schema, schemas);
  const held = ways.length === 1 ? propertiesOf(ways) : [];
  return held.every(({ name }) => name in BOUNDS) ? held : [];
};

// ------------------------------------------------------------------------------------------------------ files

/** Whether a text is a file's bytes, which OpenAPI 3.1 says with `contentEncoding`. */
const isBytes = (way: JsonObject): boolean => way.type === 'string' && way.contentEncoding === 'base64';

/** The property with the bytes, in an object that is one file and what the file itself says of it. */
const bytesIn = (way: JsonObject, schemas: JsonObject): string | undefined => {
  const properties = propertiesOf([way]);
  const bytes = properties.find(({ schema }) => waysOf(schema, schemas).some(isBytes))?.name;
  const isRead = ({ name, schema }: Property) =>
    [bytes, 'mediaType', 'contentType', 'name', 'fileName'].includes(name) || valuesOf(waysOf(schema, schemas)).length === 1;
  return properties.filter(({ required }) => required).every(isRead) ? bytes : undefined;
};

const MEDIA: readonly (readonly [RegExp, string])[] = [
  [/pdf/, 'PDF'], [/jpeg/, 'JPEG'], [/png/, 'PNG'], [/mp4/, 'MP4'], [/csv/, 'CSV'], [/html/, 'HTML'], [/markdown/, 'Markdown'],
  [/word/, 'Word'], [/excel|spreadsheet/, 'Excel'], [/powerpoint|presentation/, 'PowerPoint'], [/plain/, 'plain text'],
];

/** What a file may be, for whoever chooses one: `PDF, JPEG or PNG, up to 8.4 MB`. */
const fileNote = (ways: readonly JsonObject[], schemas: JsonObject): string => {
  const inner = propertiesOf(ways);
  const media = inner.filter(({ name }) => ['mediaType', 'contentType'].includes(name));
  const types = media.flatMap(({ schema }) => valuesOf(waysOf(schema, schemas))).map(String);
  const names = [...new Set(types.map((type) => MEDIA.find(([rule]) => rule.test(type))?.[1] ?? type))];
  const bytes = [...ways, ...inner.flatMap(({ schema }) => waysOf(schema, schemas))].filter(isBytes);
  const most = Math.max(0, ...bytes.map(({ maxLength }) => (typeof maxLength === 'number' ? (maxLength / 4) * 3 : 0)));
  const listed = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];
  const mebibytes = Math.floor(most / 2 ** 20);
  const size = mebibytes >= 1 && most % 2 ** 20 < 8 ? `${mebibytes} MiB`
    : most >= 1e6 ? `${(most / 1e6).toFixed(1).replace('.0', '')} MB` : `${Math.floor(most / 1e3)} kB`;
  return [listed, most ? `up to ${size}` : undefined].filter(Boolean).join(', ').replace(/^u/, 'U');
};

/**
 * What a JSON value looks like, with so many levels of what it holds. What is optional ends in `?`. All it takes is
 * named, and of what that holds in turn, some.
 */
const shapeAt = (ways: readonly JsonObject[], schemas: JsonObject, levels: number, most = Infinity): string => {
  const shapes = ways.map((way) => {
    const fields = propertiesOf([way]).toSorted((a, b) => Number(b.required) - Number(a.required));
    const names = fields.map(({ name, schema, required }) => {
      const inner = levels > 0 ? shapeAt(waysOf(schema, schemas), schemas, levels - 1, 12) : '';
      return `${name}${required ? '' : '?'}${inner ? `: ${inner}` : ''}`;
    });
    const some = names.length > most ? [...names.slice(0, most), '…'] : names;
    return way.type === 'array' ? `[${shapeAt(waysOf(way.items, schemas), schemas, levels, most)}]`
      : way.type === 'object' ? `{${some.join(', ') || '…'}}` : '';
  });
  const distinct = [...new Set(shapes.filter(Boolean))];
  return [...distinct.slice(0, 3), ...(distinct.length > 3 ? ['…'] : [])].join(' or ');
};

/** The same with as much of it as somebody reads at a glance: `[{kind, from, to, date?}]`. */
const shapeOf = (schema: JsonObject, schemas: JsonObject): string => {
  const shapes = [2, 1, 0].map((levels) => shapeAt(waysOf(schema, schemas), schemas, levels));
  return shapes.find((shape) => shape.length <= 200) ?? shapes[2];
};

const sentences = (...texts: string[]): string => texts.filter(Boolean).map((text) => text.replace(/[^.]$/, '$&.')).join(' ');

// ---------------------------------------------------------------------------------------------------- options

const isSecret = (path: readonly string[], ways: readonly JsonObject[]): boolean => {
  const [leaf, parent = ''] = path.toReversed();
  return (
    ways.some((way) => way.format === 'password') || /password|secret$|bearerToken|^authentication$/i.test(leaf) ||
    (leaf === 'value' && /key|secret|token/i.test(parent))
  );
};

/** The names a text lists with commas, when its pattern is `^(messages|recording)(,(messages|recording))*$`. */
const namesIn = ({ pattern }: JsonObject): string[] => {
  const [, names = '', again] = /^\^\(([\w|-]+)\)\(,\(([\w|-]+)\)\)\*\$$/.exec(String(pattern)) ?? [];
  return names && names === again ? names.split('|') : [];
};

/**
 * The options of a property: one of its own, or one for each thing it holds. `flag` is its own, and `prefix` begins
 * those of what it holds. None when it is too deep, and what holds it is JSON.
 */
const fieldsAt = (path: string[], flag: string, prefix: string, property: Property, schemas: JsonObject): InputField[] => {
  const { schema, required } = property;
  const ways = waysOf(schema, schemas);
  const description = descriptionOf(schema, schemas);
  const at = `/${path.join('/')}`;
  const field = (kind: InputField['kind'], more: Partial<InputField> = {}): InputField[] => [
    { name: path.join('.'), at, flag, kind, required, description, ...more },
  ];
  const file = (place: string) => field('file', { at: place, description: sentences(description, fileNote(ways, schemas)) });
  if (ways.length && ways.every(isBytes)) {
    return file(at);
  }
  const listed = (choices: Value[]) => (choices.length ? { choices } : {});
  const scalar = scalarOf(ways);
  const names = ways.length === 1 ? namesIn(ways[0]) : [];
  if (names.length) {
    return field('list', { of: 'string', choices: names, joined: true });
  }
  if (scalar) {
    const fallback = schema.default ?? ways.find((way) => 'default' in way)?.default;
    const format = scalar === 'string' ? formatIn(ways) : undefined;
    return field(scalar, {
      ...(format ? { format } : {}),
      ...(isSecret(path, ways) ? { secret: true } : {}),
      ...listed(valuesOf(ways)),
      ...(['string', 'number', 'boolean'].includes(typeof fallback) ? { default: fallback as Value } : {}),
    });
  }
  // One value or several of the same (`status` or `[status]`) is a list.
  const [lists, others] = [ways.filter(({ type }) => type === 'array'), ways.filter(({ type }) => type !== 'array')];
  const items = lists.flatMap((way) => waysOf(way.items, schemas));
  const of = scalarOf(items);
  if (of && (!others.length || scalarOf(others))) {
    const fallback = Array.isArray(schema.default) && schema.default.length ? { default: schema.default as Value[] } : {};
    return field('list', { of, ...listed(valuesOf(items)), ...fallback });
  }
  if (lists.length && !others.length) {
    return partsAt(path, property, items, schemas);
  }
  if (!ways.length || !ways.every(({ type }) => type === 'object')) {
    return [];
  }
  if (!ways.some((way) => object(way.properties))) {
    const values = ways.flatMap((way) => [
      ...(object(way.patternProperties) ? Object.values(way.patternProperties) : []), way.additionalProperties,
    ]);
    return field('map', { of: scalarOf(values.flatMap((value) => waysOf(value, schemas))) === 'string' ? 'string' : 'any' });
  }
  const bytes = ways.map((way) => bytesIn(way, schemas));
  if (bytes.every((name) => name && name === bytes[0])) {
    return file(`${at}/${bytes[0]}`);
  }
  const inner = path.length < 2 && ways.length === 1 ? propertiesOf(ways) : [];
  const options = inner.map((one) => {
    const [own, further] = [`${prefix}-${selector(one.name)}`, `${prefix}-${kebab(one.name)}`];
    return fieldsAt([...path, one.name], own, further, { ...one, required: required && one.required }, schemas);
  });
  // One that says nothing of itself says what it is of, and the first of them what that is.
  const [whole] = description.split(/(?<=\.)\s/);
  const spoken = (name: string) => kebab(name).replaceAll('-', ' ');
  const owner = `${spoken(path.at(-1) ?? '')}${/s$/.test(path.at(-1) ?? '') ? "'" : "'s"}`;
  const named = ({ name }: InputField) => `The ${owner} ${spoken(name.split('.').at(-1) ?? '')}.`;
  const untold = options.flat().filter((option) => !option.description);
  // A bound that speaks of `this value` says of what: `Started at: only what is this value or above it.` The first one
  // says of the whole range what no other option does: `The window of the appointments; at most 93 days.`
  const range = spoken(path.at(-1) ?? '').replace(/^./, (letter) => letter.toUpperCase());
  const isRange = inner.length > 0 && inner.every(({ name }) => name in BOUNDS);
  const told = ({ name, description: said }: InputField) => sentences(
    isRange && /\bthis value\b/.test(said) ? `${range}: ${said.replace(/^./, (letter) => letter.toLowerCase())}` : said,
    isRange && name.endsWith('.gte') && said !== description ? description : '',
  );
  return options.every((found) => found.length)
    ? options.flat().map((option) => ({
        ...option,
        description: untold.includes(option) ? sentences(named(option), option === untold[0] ? whole : '') : told(option),
      }))
    : [];
};

/** The parts of a message, each told by its `type`: `--text` adds one of text, and `--file` one that is a file. */
const partsAt = (path: string[], property: Property, ways: readonly JsonObject[], schemas: JsonObject): InputField[] => {
  const options = ways.map((way): InputField[] => {
    const properties = (way.properties ?? {}) as Record<string, JsonObject>;
    const [type] = valuesOf(waysOf(properties.type, schemas));
    const bytes = bytesIn(way, schemas);
    if (typeof type !== 'string' || !(bytes || scalarOf(waysOf(properties[type], schemas)))) {
      return [];
    }
    const description = bytes
      ? sentences(descriptionOf(way, schemas), fileNote([way], schemas))
      : descriptionOf(properties[type], schemas) || descriptionOf(property.schema, schemas);
    return [{
      name: [...path, type].join('.'), at: `/${path.join('/')}/-/${bytes ?? type}`, item: { type }, flag: type,
      kind: bytes ? 'file' : 'string', required: false, description,
    }];
  });
  return options.length && options.every((found) => found.length) ? options.flat() : [];
};

/**
 * Every option of a command's input, and what it cannot do without: one list for each branch of a union. `given`
 * are the fields its arguments fill, and a `question` is asked of a range of time with the same two options, also when
 * the range is one field: `--since` is `startedAt[gte]`, and its other bounds keep their name, `--started-at-lt`.
 */
export const optionsFor = (
  command: readonly string[],
  input: JsonObject,
  schemas: JsonObject,
  given: readonly string[],
  question: boolean
): { fields: InputField[]; needs: Need[][] } => {
  const unions = [...objects(input.anyOf), ...objects(input.oneOf)];
  const branches = unions.length ? unions : [input];
  const offered = (from: readonly JsonObject[]) => propertiesOf(from).filter(({ name }) => !given.includes(name));
  const properties = offered(branches);
  const times = question ? properties.filter(({ schema }) => isTime(schema, schemas)) : [];
  const flags = optionsOf(command, properties.map(({ name }) => name), times.map(({ name }) => name));
  const own = [...flags.values()];
  const ranges = question ? properties.filter(({ schema }) => {
    const bounds = boundsOf(schema, schemas);
    return bounds.length > 0 && bounds.every((bound) => isTime(bound.schema, schemas));
  }) : [];
  // Of two, it is when the thing happens and not when it was written down: `startsAt` before `createdAt`.
  const about = ranges.length > 1 ? ranges.filter(({ name }) => !WRITTEN.includes(name)) : ranges;
  const range = about.length === 1 && !own.includes('since') && !own.includes('until') ? about[0].name : undefined;
  const flagOf = ({ name, flag }: InputField): string => {
    const [holder, bound = ''] = name.split('.');
    return (holder === range && BOUNDS[bound]) || flag;
  };
  const allAt = ({ name, schema, required }: Property): InputField[] => {
    const flag = flags.get(name) ?? '';
    const found = fieldsAt([name], flag, kebab(name), { name, schema, required }, schemas);
    const description = descriptionOf(schema, schemas);
    const shape = shapeOf(schema, schemas);
    const secret = isSecret([name], waysOf(schema, schemas)) ? { secret: true } : {};
    return found.length ? found : [{ name, at: `/${name}`, flag, kind: 'json', shape, required, description, ...secret }];
  };
  const optionsAt = (property: Property) =>
    allAt(property).map((field) => (field.name === property.name && takesNull(property.schema, schemas) ? { ...field, nullable: true } : field)).map((field) =>
      // A field keeps its name before a file that an object of the same words holds: `templateHeader`, `template.header`.
      field.kind === 'file' && field.name.includes('.') && own.includes(field.flag) ? { ...field, flag: `${field.flag}-file` }
        : { ...field, flag: flagOf(field) });
  const fields = properties.flatMap(optionsAt);
  const twice = fields.find(({ flag }, at) => fields.findIndex((other) => other.flag === flag) !== at);
  if (twice) {
    throw new Error(`${command.join(' ')}: two fields share --${twice.flag}`);
  }

  const needs = branches.map((branch): Need[] => {
    const asked = offered([branch]).filter(({ required }) => required);
    const one = (choices: Value[] = []) => (choices.length === 1 ? { value: choices[0] } : {});
    const found = asked.flatMap(optionsAt).filter(({ required }) => required)
      .map(({ flag, choices }): Need => ({ flag, ...one(choices) }));
    // With nothing required, what it is for: a message has a text, and an import its file.
    const main = fields.find(({ item }) => item) ?? fields.find(({ kind }) => kind === 'file');
    return found.length || !main ? found : [{ flag: main.flag }];
  });
  // What a branch of a union is asked for by: the value only it takes, or the option only it needs.
  const everywhere = (flag: string) => needs.filter((need) => need.some((it) => it.flag === flag)).length;
  const marks = needs.map((need) => need.find(({ value }) => value !== undefined) ?? need.find(({ flag }) => everywhere(flag) === 1));
  const only = ({ name }: InputField): string => {
    const top = name.split('.')[0];
    const holds = branches.map((branch) => top in (branch.properties as JsonObject));
    const found = marks.filter((mark, at): mark is Need => holds[at] && mark !== undefined && mark.flag !== flags.get(top));
    const said = found.map(({ flag, value }, at) =>
      found[at - 1]?.flag === flag ? String(value) : `--${flag}${value === undefined ? '' : ` ${value}`}`);
    return holds.every(Boolean) || !said.length ? '' : `with ${said.join(' or ')}`;
  };
  const noted = fields.map((field) => {
    const when = unions.length ? only(field) : '';
    return when ? { ...field, description: sentences(field.description, `Only ${when}`) } : field;
  });
  return { fields: noted, needs };
};
