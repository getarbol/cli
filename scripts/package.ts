import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/**
 * The npm packages of a release, in dist/npm: one per platform with its program, which
 * `bun run build:platforms` left in target/, and @arbol-ai/cli, whose launcher (npm/arbol.cjs) runs the one npm
 * installed. Each asks for exactly its own version, so a program never runs under another release's launcher.
 */
export const PLATFORMS = [
  { name: 'darwin-arm64', target: 'aarch64-apple-darwin', os: 'darwin', cpu: ['arm64'] },
  { name: 'darwin-x64', target: 'x86_64-apple-darwin', os: 'darwin', cpu: ['x64'] },
  { name: 'linux-arm64', target: 'aarch64-unknown-linux-musl', os: 'linux', cpu: ['arm64'] },
  { name: 'linux-x64', target: 'x86_64-unknown-linux-musl', os: 'linux', cpu: ['x64'] },
  // Windows on ARM runs it too.
  { name: 'win32-x64', target: 'x86_64-pc-windows-gnu', os: 'win32', cpu: ['x64', 'arm64'] },
] as const;

const root = resolve(import.meta.dir, '..');
const out = join(root, 'dist/npm');

const write = async (folder: string, manifest: object) => {
  await writeFile(join(folder, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await copyFile(join(root, 'LICENSE'), join(folder, 'LICENSE'));
};

const cargo = (...args: string[]) =>
  execFileSync('cargo', args, { cwd: root, encoding: 'utf-8', maxBuffer: 1 << 28 });

/** The licenses of everything a program is built from, whose authors ask that they travel with it. */
const licenses = async (target: string): Promise<string> => {
  const { packages } = JSON.parse(cargo('metadata', '--format-version', '1', '--locked')) as {
    packages: { name: string; version: string; license: string | null; repository: string | null; manifest_path: string }[];
  };
  const tree = cargo('tree', '--locked', '--edges', 'normal', '--target', target, '--prefix', 'none', '--format', '{p}');
  const used = new Set(tree.split('\n').map((line) => line.split(' ').slice(0, 2).join(' v').replace(' vv', ' v')));
  const others = packages.filter(({ name, version }) => name !== 'arbol' && used.has(`${name} v${version}`));
  // Many share one text, which is written once under all of them.
  const texts = new Map<string, string[]>();
  for (const { name, version, license, repository, manifest_path } of others) {
    const folder = dirname(manifest_path);
    const files = (await readdir(folder)).filter((file) => /^(?:licen[cs]e|copying|notice|unlicense)/i.test(file));
    const found = await Promise.all(files.map((file) => readFile(join(folder, file), 'utf-8').catch(() => '')));
    for (const text of found.length ? found : [`${license ?? 'No license named'}: ${repository ?? ''}`]) {
      const own = `${name} ${version} (${license ?? 'its own'})`;
      texts.set(text.trim(), [...(texts.get(text.trim()) ?? []), own]);
    }
  }
  const blocks = [...texts].map(([text, names]) => `${names.join('\n')}\n\n${text}`);
  return `${['The Arbol CLI is built with:', ...blocks].join(`\n\n${'-'.repeat(80)}\n\n`)}\n`;
};

export const packageRelease = async (version: string) => {
  const { release, openapiContentSha256 } = JSON.parse(
    await readFile(join(root, 'generated/generation.json'), 'utf-8')
  ) as { release: string; openapiContentSha256: string };
  const shared = {
    version,
    license: 'Apache-2.0',
    homepage: 'https://docs.getarbol.com/en/developers/cli/',
    repository: { type: 'git', url: 'git+https://github.com/getarbol/project-arbol-cli.git' },
    bugs: 'https://github.com/getarbol/project-arbol-cli/issues',
    engines: { node: '>=18' },
    publishConfig: { access: 'public' },
  };
  await rm(out, { recursive: true, force: true });
  for (const { name, target, os, cpu } of PLATFORMS) {
    const folder = join(out, `cli-${name}`);
    const program = os === 'win32' ? 'arbol.exe' : 'arbol';
    await mkdir(join(folder, 'bin'), { recursive: true });
    // Its mode travels with it: npm publishes the program executable.
    await copyFile(join(root, 'target', target, 'release', program), join(folder, 'bin', program));
    await write(folder, {
      name: `@arbol-ai/cli-${name}`,
      description: `The Arbol CLI's program for ${name}, which @arbol-ai/cli runs.`,
      ...shared,
      os: [os],
      cpu,
      files: ['bin', 'LICENSE', 'THIRD-PARTY-LICENSES.txt'],
    });
    await writeFile(join(folder, 'THIRD-PARTY-LICENSES.txt'), await licenses(target));
  }
  const folder = join(out, 'cli');
  await mkdir(join(folder, 'bin'), { recursive: true });
  await copyFile(join(root, 'npm/arbol.cjs'), join(folder, 'bin/arbol.cjs'));
  await copyFile(join(root, 'README.md'), join(folder, 'README.md'));
  await write(folder, {
    name: '@arbol-ai/cli',
    description: 'The Arbol API from your terminal, a script or an agent, with commands generated from its OpenAPI.',
    keywords: ['arbol', 'cli', 'api', 'openapi'],
    ...shared,
    bin: { arbol: 'bin/arbol.cjs' },
    files: ['bin', 'README.md', 'LICENSE'],
    optionalDependencies: Object.fromEntries(PLATFORMS.map(({ name }) => [`@arbol-ai/cli-${name}`, version])),
    // The API its commands were generated from.
    arbol: { openapi: { release, sha256: openapiContentSha256 } },
  });
};

if (import.meta.main) {
  const [version, extra] = process.argv.slice(2);
  if (!version || extra || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Usage: bun scripts/package.ts <version>');
  }
  await packageRelease(version);
  console.log(`dist/npm holds @arbol-ai/cli@${version} and its ${PLATFORMS.length} platforms`);
}
