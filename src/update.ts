import { spawn } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

/** The package this CLI is published as, and where npm answers its latest release. */
export const PACKAGE = '@arbol-ai/cli';
const LATEST_URL = 'https://registry.npmjs.org/@arbol-ai/cli/latest';
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

/** How to replace the installed CLI with another release, or why this CLI cannot do it by itself. */
export type Installer =
  | { kind: 'run'; command: string; args: string[]; cwd?: string }
  | { kind: 'manual'; reason: string };

/** The newest release npm publishes, checked to be a plain version before it reaches a command line. */
export async function latestVersion(): Promise<string> {
  const response = await fetch(LATEST_URL, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`npm did not answer the latest ${PACKAGE} release (HTTP ${response.status})`);
  }
  const body = (await response.json()) as { version?: unknown };
  if (typeof body.version !== 'string' || !RELEASE_VERSION.test(body.version)) {
    throw new Error(`npm answered no valid version for ${PACKAGE}`);
  }
  return body.version;
}

/** Whether release `candidate` is newer than `current`, both `major.minor.patch`. */
export function isNewer(candidate: string, current: string): boolean {
  const next = candidate.split('.').map(Number);
  const now = current.split('.').map(Number);
  for (let part = 0; part < 3; part++) {
    const difference = (next[part] ?? 0) - (now[part] ?? 0);
    if (difference !== 0) {
      return difference > 0;
    }
  }
  return false;
}

/** The answer of a command such as `npm root --global`, or null when it cannot run. */
function answerOf(command: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf-8');
    });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 ? output.trim() : null));
  });
}

/** Whether the folder's own package.json lists the CLI, as a folder installed with `npm install @arbol-ai/cli` does. */
function dependsOnCli(folder: string): boolean {
  try {
    const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf-8')) as {
      dependencies?: Record<string, unknown>;
    };
    return manifest.dependencies?.[PACKAGE] !== undefined;
  } catch {
    return false;
  }
}

/**
 * How the running CLI was installed, read from where its script lives, and the command that installs
 * `version` the same way: npm's or Bun's or pnpm's global packages, or a folder of its own. The same
 * package manager replaces it in the same place, so the `arbol` on the PATH is the one updated.
 */
export async function installerFor(script: string, version: string): Promise<Installer> {
  const spec = `${PACKAGE}@${version}`;
  const path = realpathSync(script);
  const marker = `${sep}node_modules${sep}@arbol-ai${sep}cli${sep}`;
  const at = path.lastIndexOf(marker);
  if (at < 0) {
    return { kind: 'manual', reason: 'This arbol runs from a source checkout; update it with git.' };
  }
  const modules = path.slice(0, at + `${sep}node_modules`.length);
  const owner = dirname(modules);
  if (path.includes(`${sep}_npx${sep}`)) {
    return { kind: 'manual', reason: `npx runs a cached copy; run npx ${spec} instead.` };
  }
  if (path.includes(`${sep}.bun${sep}install${sep}global${sep}`)) {
    return { kind: 'run', command: 'bun', args: ['add', '--global', spec] };
  }
  if (path.includes(`${sep}pnpm${sep}global${sep}`)) {
    return { kind: 'run', command: 'pnpm', args: ['add', '--global', spec] };
  }
  if (dependsOnCli(owner)) {
    const bun = existsSync(join(owner, 'bun.lock')) || existsSync(join(owner, 'bun.lockb'));
    return bun
      ? { kind: 'run', command: 'bun', args: ['add', '--exact', spec], cwd: owner }
      : { kind: 'run', command: 'npm', args: ['install', '--save-exact', '--ignore-scripts', spec], cwd: owner };
  }
  const npmGlobal = await answerOf('npm', ['root', '--global']);
  const npmGlobalPath = npmGlobal && existsSync(npmGlobal) ? realpathSync(npmGlobal) : null;
  if (npmGlobalPath === realpathSync(modules)) {
    return { kind: 'run', command: 'npm', args: ['install', '--global', '--ignore-scripts', spec] };
  }
  return { kind: 'manual', reason: `Install it the way you did before, or run npm install --global ${PACKAGE}.` };
}

/**
 * Run the installer in this terminal, so its progress and errors show as they happen. They go to
 * stderr, which keeps stdout for the command's own result, as `--json` needs.
 */
export function runInstaller(installer: Extract<Installer, { kind: 'run' }>): Promise<void> {
  return new Promise((resolve, reject) => {
    // Windows starts npm, bun and pnpm through their .cmd shims, which need a shell. The arguments are
    // fixed words and a checked version, so the shell reads nothing a person or a server typed.
    const child = spawn(installer.command, installer.args, {
      cwd: installer.cwd,
      stdio: ['ignore', 2, 2],
      shell: process.platform === 'win32',
    });
    child.on('error', (error) => reject(new Error(`Could not run ${installer.command}: ${error.message}`)));
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${installer.command} ${installer.args.join(' ')} failed with exit code ${code}`));
    });
  });
}
