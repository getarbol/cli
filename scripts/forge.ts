import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

/**
 * Cloudflare Forge, the npm package `@cloudflare/forge` pinned in package.json: its binary comes in the
 * package for this platform, and plugins are compiled from generation/plugins with its `forge-plugin`
 * (jco) into .forge/plugins/ (ignored).
 */
const root = resolve(import.meta.dir, '..');
const forgeDir = dirname(createRequire(join(root, 'package.json')).resolve('@cloudflare/forge/package.json'));

/** Which Forge generated: the package and its version. */
export async function forgeVersion(): Promise<{ package: string; version: string }> {
  const manifest = JSON.parse(await readFile(join(forgeDir, 'package.json'), 'utf-8')) as {
    name: string;
    version: string;
  };
  return { package: manifest.name, version: manifest.version };
}

const built = new Map<string, string>();

/** A plugin of generation/plugins compiled to a WebAssembly component, once per process. */
export async function buildPlugin(name: string): Promise<string> {
  const known = built.get(name);
  if (known) {
    return known;
  }
  const entry = join(root, 'generation/plugins', `${name}.ts`);
  const out = join(root, '.forge/plugins', `${name}.wasm`);
  await mkdir(join(root, '.forge/plugins'), { recursive: true });
  execFileSync('node', [join(forgeDir, 'bin/forge-plugin.mjs'), 'build', entry, '-o', out], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  built.set(name, out);
  return out;
}

/** Run one plugin over a document into a directory, which Forge fills. */
export function runPlugin(plugin: string, document: string, out: string): void {
  execFileSync(
    'node',
    [join(forgeDir, 'bin/forge.cjs'), 'generate', '--input', document, '--target', `wasm://${plugin}`, '--out', out],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  );
}
