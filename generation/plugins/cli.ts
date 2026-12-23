/**
 * The `arbol` CLI's commands, as a Forge plugin: `commands.json` and `schemas.json`, which the program
 * (src/api/catalog.rs) carries, parses and sends. Each command comes from one published operation; Forge's
 * model says whether it is hidden or must be confirmed (every deletion is). The exact input schema and the
 * components it references travel as they are, so the CLI validates exactly what the owner will.
 */
import { definePlugin } from '@cloudflare/forge/plugin';
import type { Forge } from '@cloudflare/forge/plugin';

import { file, json, surfaces } from './shared';
import type { Operation } from './shared';

/** What a person reads before a deletion: Forge's sentence, or the first the API says of it. */
function confirmation(op: Operation, forgeSentence: string | undefined): string | null {
  if (forgeSentence) {
    return forgeSentence;
  }
  if (op.effect !== 'delete' && forgeSentence === undefined) {
    return null;
  }
  const [first] = op.description.split(/(?<=\.)\s/);
  // Some tell an agent when to call it, which is not what it does.
  const consequence = !first || first.startsWith('Use ') ? `${op.title}.` : first;
  return op.title.startsWith('Delete ') ? `${consequence} This cannot be undone.` : consequence;
}

function commands(forge: Forge) {
  const { rest, document } = surfaces(forge);
  const entries = rest.map(({ op, method }) => {
    const command = {
      operation: op.id,
      title: op.title,
      description: op.description === op.title ? '' : op.description,
      method: op.method,
      path: op.path,
      pathFields: op.pathFields,
      query: op.query,
      headers: op.headers,
      body: op.body,
      download: op.download,
      effect: op.effect,
      question: op.question,
      outcome: op.outcome,
      inspect: op.inspect,
      ...op.listing,
      confirmation: confirmation(op, method.confirmation),
      hidden: method.hidden,
      deprecated: method.deprecated,
      authorization: {
        allowUserSession: op.allowUserSession,
        allowApiKey: op.allowApiKey,
        scopes: op.scopes,
        scopeMatch: op.scopeMatch,
      },
      fields: op.fields,
      needs: op.needs,
      inputSchema: op.inputSchema,
      resultSchema: op.download ? null : document.resultSchemas[op.id],
    };
    return [op.command.join(' '), command] as const;
  });
  // An input's own schema travels in its command; the rest are what the commands reference.
  const inputs = new Set(rest.map(({ op }) => op.inputType));
  const schemas = Object.fromEntries(Object.entries(document.schemas).filter(([name]) => !inputs.has(name)));
  return { commands: Object.fromEntries(entries), schemas };
}

export const { generate } = definePlugin({
  generate(forge) {
    const { commands: found, schemas } = commands(forge);
    return [file('commands.json', `${json(found)}\n`), file('schemas.json', `${json(schemas)}\n`)];
  },
});
