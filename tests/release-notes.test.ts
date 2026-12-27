import { expect, test } from 'bun:test';

import { releaseNotes } from '../scripts/release-notes';

const command = (operation: string, options: Record<string, 'required' | 'optional'> = {}) => ({
  operation,
  fields: Object.entries(options).map(([flag, need]) => ({ flag, required: need === 'required' })),
});

test('the notes list what a release removes, renames, asks for and adds, what breaks a script first', () => {
  const before = {
    'agenda sites list': command('agenda.listSites'),
    'agenda visits get': command('agenda.getVisit'),
    'agenda visits list': command('agenda.listVisits', { limit: 'optional', site: 'optional', day: 'optional' }),
    'agenda waitlist join': command('agenda.joinWaitlist', { reason: 'required' }),
  };
  const now = {
    'agenda locations list': command('agenda.listSites'),
    'agenda visits cancel': command('agenda.cancelVisit', { reason: 'required' }),
    'agenda visits list': command('agenda.listVisits', {
      limit: 'optional', day: 'required', location: 'required', status: 'optional', order: 'optional',
    }),
    'agenda waitlist join': command('agenda.joinWaitlist', { reason: 'required' }),
  };

  expect(releaseNotes(before, now)).toBe(`## Removed commands

- \`arbol agenda sites list\`, now \`arbol agenda locations list\`
- \`arbol agenda visits get\`

## Removed options

- \`arbol agenda visits list\`: \`--site\`

## Options now required

- \`arbol agenda visits list\`: \`--day\`, \`--location\`

## New commands

- \`arbol agenda locations list\`
- \`arbol agenda visits cancel\`

## New options

- \`arbol agenda visits list\`: \`--status\`, \`--order\`
`);
});

test('the notes say so when no command or option changed', () => {
  const same = { 'agenda visits list': command('agenda.listVisits', { limit: 'optional' }) };
  expect(releaseNotes(same, same)).toBe('No command of the API was added or removed, and their options are the same.\n');
});
