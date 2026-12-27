import { execFileSync } from 'node:child_process';

import { highest, next } from '../generation/release';

/**
 * The versions of the CLI, from the repository's tags: Publish tags the commit of each release `v<version>`.
 *   latest  the highest one
 *   next    the one Publish gives the next release
 */
const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf-8' }).split('\n');
const versions = tags.filter(Boolean).map((tag) => tag.slice(1));

const [command, extra] = process.argv.slice(2);
if (command === 'latest' && !extra) {
  const latest = highest(versions);
  if (!latest) {
    throw new Error('This clone has no tag of a 0.0.x release. Fetch them with git fetch --tags');
  }
  console.log(latest);
} else if (command === 'next' && !extra) {
  console.log(next(versions));
} else {
  throw new Error('Usage: bun scripts/release.ts latest | next');
}
