import { BUMPS, forOpenapi, next, type Bump, type Packument } from '../generation/release';

/**
 * Versions for the release workflows, from the npm registry (see generation/release.ts):
 *   next <patch|minor|major>  the version Publish gives @arbol-ai/cli
 *   sdk <sha256>              the highest @arbol-ai/sdk generated from that OpenAPI content; nothing if none
 */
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
  console.log(next(Object.keys((await packument('@arbol-ai/cli')).versions ?? {}), argument as Bump));
} else if (command === 'sdk' && /^[0-9a-f]{64}$/.test(argument ?? '') && !extra) {
  console.log(forOpenapi(await packument('@arbol-ai/sdk'), argument!) ?? '');
} else {
  throw new Error('Usage: bun scripts/release.ts next <patch|minor|major> | sdk <sha256>');
}
