/** How a release moves the version: a release Generate starts raises the minor, one by hand a patch. */
export type Bump = 'patch' | 'minor' | 'major';

export const BUMPS: readonly Bump[] = ['patch', 'minor', 'major'];

/**
 * The first version of this program. npm holds lower ones under the same name, so it starts a major of its own.
 */
export const FIRST = '6.0.0';

type Triple = [number, number, number];

/** A release version (MAJOR.MINOR.PATCH, no pre-release or build); anything else is undefined. */
function parse(version: string): Triple | undefined {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function compare(a: Triple, b: Triple): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** The highest release version among `versions`, ignoring pre-releases such as 0.0.0-stage. */
export function highest(versions: Iterable<string>): string | undefined {
  let best: Triple | undefined;
  for (const version of versions) {
    const triple = parse(version);
    if (triple && (!best || compare(triple, best) > 0)) {
      best = triple;
    }
  }
  return best?.join('.');
}

/** The version after the highest published one: 6.0.0 while nothing of 6.x or later is published. */
export function next(published: Iterable<string>, bump: Bump): string {
  const top = highest(published);
  const triple = top ? parse(top)! : undefined;
  if (!triple || triple[0] < 6) {
    return FIRST;
  }
  const [major, minor, patch] = triple;
  switch (bump) {
    case 'major':
      return `${major + 1}.0.0`;
    case 'minor':
      return `${major}.${minor + 1}.0`;
    case 'patch':
      return `${major}.${minor}.${patch + 1}`;
  }
}

/** A package's registry document (https://registry.npmjs.org/<name>), as far as a release reads it. */
export interface Packument {
  versions?: Record<string, unknown>;
}
