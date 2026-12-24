import { BUMPS, next, type Bump, type Packument } from '../generation/release';
import { PLATFORMS } from './package';

/**
 * The version Publish gives @arbol-ai/cli, from the npm registry (see generation/release.ts):
 *   next <patch|minor|major>
 * It is above every version of the programs' packages too. A release that failed halfway leaves its number to some
 * of them, and a later one with that number would mix programs of two commits.
 */
const PACKAGES = ['@arbol-ai/cli', ...PLATFORMS.map(({ name }) => `@arbol-ai/cli-${name}`)];

async function packument(name: string): Promise<Packument> {
  const response = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2f')}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) {
    return {};
  }
  if (!response.ok) {
    throw new Error(`${name}: the npm registry answered ${response.status}`);
  }
  return (await response.json()) as Packument;
}

const [command, argument, extra] = process.argv.slice(2);
if (command === 'next' && BUMPS.includes(argument as Bump) && !extra) {
  const packuments = await Promise.all(PACKAGES.map(packument));
  console.log(next(packuments.flatMap(({ versions }) => Object.keys(versions ?? {})), argument as Bump));
} else {
  throw new Error('Usage: bun scripts/release.ts next <patch|minor|major>');
}
