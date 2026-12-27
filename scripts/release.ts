import { execFileSync } from 'node:child_process';

import { BUMPS, highest, next, type Bump } from '../generation/release';

/**
 * The versions of the CLI, from the repository's tags: Publish tags the commit of each release `v<version>`.
 *   latest                      the highest one
 *   next <patch|minor|major>    the one Publish gives the next release
 */
const versions = () => {
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf-8' }).split('\n');
  const found = tags.filter(Boolean).map((tag) => tag.slice(1));
  if (!highest(found)) {
    throw new Error('This clone has no version tags. Fetch them with git fetch --tags');
  }
  return found;
};

const [command, argument, extra] = process.argv.slice(2);
if (command === 'latest' && !argument) {
  console.log(highest(versions()));
} else if (command === 'next' && BUMPS.includes(argument as Bump) && !extra) {
  console.log(next(versions(), argument as Bump));
} else {
  throw new Error('Usage: bun scripts/release.ts latest | next <patch|minor|major>');
}
