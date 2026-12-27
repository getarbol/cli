import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { formula } from './formula';
import { sha256 } from '../generation/json';

/**
 * The files of a GitHub release, in dist/release: an archive per platform with its program, which
 * `bun run build:platforms` left in target/, and SHA256SUMS, which lists them. install.sh, install.ps1, Homebrew and
 * `arbol upgrade` (src/commands/upgrade.rs) all download these. dist/arbol.rb is the Homebrew formula of the release.
 */
export const PLATFORMS = [
  { name: 'darwin-arm64', target: 'aarch64-apple-darwin' },
  { name: 'darwin-x64', target: 'x86_64-apple-darwin' },
  { name: 'linux-arm64', target: 'aarch64-unknown-linux-musl' },
  { name: 'linux-x64', target: 'x86_64-unknown-linux-musl' },
  // Windows on ARM runs it too.
  { name: 'windows-x64', target: 'x86_64-pc-windows-gnu' },
] as const;

const root = resolve(import.meta.dir, '..');
const dist = join(root, 'dist');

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

/** An archive with the same bytes whenever it is made of the same files. */
const pack = (folder: string, archive: string, files: readonly string[]) => {
  const same = ['--sort=name', '--owner=0', '--group=0', '--numeric-owner', '--mtime=@0'];
  execFileSync('tar', [...same, '--use-compress-program=gzip -9n', '-cf', archive, '-C', folder, ...files]);
};

export const packageRelease = async (version: string) => {
  await rm(dist, { recursive: true, force: true });
  await mkdir(join(dist, 'release'), { recursive: true });
  const sums = new Map<string, string>();
  for (const { name, target } of PLATFORMS) {
    const folder = join(dist, 'work', name);
    const program = name.startsWith('windows') ? 'arbol.exe' : 'arbol';
    await mkdir(folder, { recursive: true });
    // Its mode travels with it.
    await copyFile(join(root, 'target', target, 'release', program), join(folder, program));
    await copyFile(join(root, 'LICENSE'), join(folder, 'LICENSE'));
    await writeFile(join(folder, 'THIRD-PARTY-LICENSES.txt'), await licenses(target));
    const archive = `arbol-${name}.tar.gz`;
    pack(folder, join(dist, 'release', archive), [program, 'LICENSE', 'THIRD-PARTY-LICENSES.txt']);
    sums.set(archive, sha256(await readFile(join(dist, 'release', archive))));
  }
  const lines = [...sums].map(([archive, sum]) => `${sum}  ${archive}\n`);
  await writeFile(join(dist, 'release/SHA256SUMS'), lines.join(''));
  await writeFile(join(dist, 'arbol.rb'), formula(version, sums));
  await rm(join(dist, 'work'), { recursive: true });
};

if (import.meta.main) {
  const [version, extra] = process.argv.slice(2);
  if (!version || extra || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Usage: bun scripts/package.ts <version>');
  }
  await packageRelease(version);
  console.log(`dist/release holds Arbol CLI ${version} for ${PLATFORMS.length} platforms`);
}
