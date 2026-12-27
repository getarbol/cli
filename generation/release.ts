/** The first version. Every release raises the last number alone, also one that breaks something: its notes say so. */
export const FIRST = '0.0.1';

/** The number of a `0.0.x` release; anything else, such as 0.0.0-stage, 0.0.0 or 7.0.0, is undefined. */
function patch(version: string): number | undefined {
  const match = /^0\.0\.([1-9]\d*)$/.exec(version);
  return match ? Number(match[1]) : undefined;
}

/** The highest `0.0.x` release among `versions`, ignoring any other. */
export function highest(versions: Iterable<string>): string | undefined {
  const patches = [...versions].map(patch).filter((number) => number !== undefined);
  return patches.length ? `0.0.${Math.max(...patches)}` : undefined;
}

/** The version after the highest published one. */
export function next(published: Iterable<string>): string {
  const top = highest(published);
  return top ? `0.0.${patch(top)! + 1}` : FIRST;
}
