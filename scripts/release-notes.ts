import { readFile } from 'node:fs/promises';

/** What a release's notes read of generated/commands.json. */
type Commands = Record<string, { operation: string; fields: { flag: string; required: boolean }[] }>;

/** The commands and options that a release removes and adds, in Markdown. What can break a script goes first. */
export const releaseNotes = (before: Commands, now: Commands): string => {
  const line = (command: string, detail = '') => `- \`arbol ${command}\`${detail}`;
  const nameOf = new Map(Object.entries(now).map(([command, { operation }]) => [operation, command]));
  const removed = Object.keys(before).filter((command) => !(command in now)).map((command) => {
    const renamed = nameOf.get(before[command].operation);
    return line(command, renamed && `, now \`arbol ${renamed}\``);
  });
  const added = Object.keys(now).filter((command) => !(command in before)).map((command) => line(command));

  const changes = Object.keys(now).filter((command) => command in before).map((command) => {
    const old = new Map(before[command].fields.map(({ flag, required }) => [flag, required]));
    const { fields } = now[command];
    return {
      command,
      removed: [...old.keys()].filter((flag) => !fields.some((field) => field.flag === flag)),
      required: fields.filter(({ flag, required }) => required && !old.get(flag)).map(({ flag }) => flag),
      added: fields.filter(({ flag, required }) => !required && !old.has(flag)).map(({ flag }) => flag),
    };
  });
  const options = (change: 'removed' | 'required' | 'added') =>
    changes.filter((it) => it[change].length)
      .map((it) => line(it.command, `: ${it[change].map((flag) => `\`--${flag}\``).join(', ')}`));

  const sections = Object.entries({
    'Removed commands': removed,
    'Removed options': options('removed'),
    'Options now required': options('required'),
    'New commands': added,
    'New options': options('added'),
  }).filter(([, lines]) => lines.length);
  return sections.length
    ? sections.map(([title, lines]) => `## ${title}\n\n${lines.join('\n')}\n`).join('\n')
    : 'No command of the API was added or removed, and their options are the same.\n';
};

if (import.meta.main) {
  const [before, now, extra] = process.argv.slice(2);
  if (!before || !now || extra) {
    throw new Error('Usage: bun scripts/release-notes.ts <previous commands.json> <commands.json>');
  }
  const read = async (path: string) => JSON.parse(await readFile(path, 'utf-8')) as Commands;
  process.stdout.write(releaseNotes(await read(before), await read(now)));
}
