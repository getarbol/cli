import { spawnSync } from 'node:child_process';

import { PLATFORMS } from './package';

/**
 * Every platform's program, built on one Linux machine: cargo-zigbuild links each with Zig, which carries
 * the C libraries of all of them. ARBOL_CLI_VERSION is the version each one says it is.
 */
if (!/^\d+\.\d+\.\d+$/.test(process.env.ARBOL_CLI_VERSION ?? '')) {
  throw new Error('Set ARBOL_CLI_VERSION to the version to build');
}
const targets = PLATFORMS.map(({ target }) => target);
const run = (command: string, args: string[]) => {
  // Zig builds for its own version of macOS unless told the oldest one to run on.
  const env = { ...process.env, MACOSX_DEPLOYMENT_TARGET: '11.0' };
  const { status } = spawnSync(command, args, { stdio: 'inherit', env });
  if (status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed`);
  }
};
run('rustup', ['target', 'add', ...targets]);
for (const target of targets) {
  run('cargo', ['zigbuild', '--release', '--locked', '--target', target]);
}
