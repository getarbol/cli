/**
 * The `arbol` CLI's commands, as a Forge plugin: `commands.ts`, which the hand-written runtime
 * (`src/index.ts`) parses, validates and sends. Each command comes from one published
 * operation; Forge's model gives each flag's allowed values and default from the operation's input type,
 * and whether the command is hidden or must be confirmed (every deletion is). The exact input schema and the components it references travel as they
 * are, so the CLI validates exactly what the owner will.
 */
import { definePlugin } from '@cloudflare/forge/plugin';
import type { Forge, Model, Type } from '@cloudflare/forge/plugin';

import { allModels, banner, file, json, surfaces } from './shared';
import type { Operation } from './shared';

/** The values a flag accepts, when its type is a closed list (an enum, or a list of one). */
function choices(type: Type): (string | number | boolean)[] | null {
  if (type.kind === 'enum') {
    return [...type.values];
  }
  if (type.kind === 'array') {
    return choices(type.elem);
  }
  if (type.kind === 'model') {
    return choices(type.model.type);
  }
  if (type.kind === 'union') {
    // One value or several of the same list (`status` or `[status]`); null is not typed on a command line.
    const lists = type.members
      .filter((member) => !(member.kind === 'scalar' && member.scalar === 'null'))
      .map((member) => choices(member));
    return lists.length && lists.every(Boolean) ? [...new Set(lists.flatMap((list) => list ?? []))] : null;
  }
  return null;
}

/** The sentence a person confirms before a deletion: Forge's, or one the CLI writes for every delete. */
function confirmation(op: Operation, forgeSentence: string | undefined): string | null {
  if (forgeSentence !== undefined) {
    return forgeSentence || `${op.title}?`;
  }
  return op.effect === 'delete' ? `${op.title}. This cannot be undone.` : null;
}

function inputFields(models: Map<string, Model>, op: Operation) {
  const model = models.get(op.inputType);
  const type = model?.type;
  return type?.kind === 'object' ? new Map(type.fields.map((field) => [field.wireName, field])) : new Map();
}

function commands(forge: Forge): string {
  const { rest, document } = surfaces(forge);
  const models = new Map<string, Model>(allModels(forge).map((model) => [model.schemaName, model]));
  const result: Record<string, unknown> = {};
  for (const { op, method } of rest) {
    const typed = inputFields(models, op);
    result[op.command.join(' ')] = {
      operation: op.id,
      bareResponse: op.bareResponse,
      authorization: {
        allowUserSession: op.allowUserSession,
        allowApiKey: op.allowApiKey,
        actorKinds: op.actorKinds,
        scopes: op.scopes,
        scopeMatch: op.scopeMatch,
      },
      sdkPath: [...method.group.path, method.name].map((part) => part.camel()),
      pathField: op.pathField,
      fields: op.fields.map((field) => {
        const forgeField = typed.get(field.name);
        const allowed = forgeField ? choices(forgeField.type) : null;
        return {
          ...field,
          ...(allowed ? { choices: allowed } : {}),
          ...(forgeField?.default === undefined ? {} : { default: forgeField.default }),
        };
      }),
      inputSchema: op.inputSchema,
      title: op.title,
      description: method.description === op.title ? '' : method.description,
      effect: op.effect,
      confirmation: confirmation(op, method.confirmation),
      hidden: method.hidden,
    };
  }
  return `${banner}export const commands = ${json(result)} as const;
export const schemaComponents = ${json(document.schemas)} as const;
`;
}

export const { generate, generateGroup } = definePlugin({
  generate(forge) {
    const { document } = surfaces(forge);
    return [
      file('commands.ts', commands(forge)),
      file('result-schemas.ts', `${banner}export const resultSchemas: Record<string, object> = ${json(document.resultSchemas)};\n`),
    ];
  },
});
