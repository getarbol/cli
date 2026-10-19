/** How a release moves the version: a release Generate starts raises the minor, one by hand a patch. */
export type Bump = 'patch' | 'minor' | 'major';

export const BUMPS: readonly Bump[] = ['patch', 'minor', 'major'];

/** The first release of the 2.x line, whatever the bump: before it the versions were 1.YYYYMMDD.HHMMSS. */
export const FIRST = '2.1.0';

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

/** The version after the highest published one: 2.1.0 while nothing of 2.x or later is published. */
export function next(published: Iterable<string>, bump: Bump): string {
  const top = highest(published);
  const triple = top ? parse(top)! : undefined;
  if (!triple || triple[0] < 2) {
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

/** A package's registry document (https://registry.npmjs.org/<name>): each version's package.json. */
export interface Packument {
  versions?: Record<string, { arbol?: { openapi?: { release?: unknown; sha256?: unknown } } }>;
}

/** The highest version of a package whose package.json says it was generated from this OpenAPI content. */
export function forOpenapi(packument: Packument, sha256: string): string | undefined {
  const versions = packument.versions ?? {};
  return highest(Object.keys(versions).filter((version) => versions[version]?.arbol?.openapi?.sha256 === sha256));
}
