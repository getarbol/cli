#!/usr/bin/env node
// Runs the Arbol CLI's program for this machine, which npm installs beside this package.
const { spawn } = require('node:child_process');
const { copyFileSync, mkdtempSync, rmSync } = require('node:fs');
const { constants, tmpdir } = require('node:os');
const { join } = require('node:path');

// Windows on ARM runs the x64 program.
const platform = `${process.platform}-${process.platform === 'win32' ? 'x64' : process.arch}`;
const windows = process.platform === 'win32';
const args = process.argv.slice(2);

const find = () => {
  try {
    return require.resolve(`@arbol-ai/cli-${platform}/bin/arbol${windows ? '.exe' : ''}`);
  } catch {
    process.stderr.write(
      `Error: The Arbol CLI has no program for ${platform} here. If this system is supported, npm was told to ` +
        'skip optional dependencies; install it again without --omit=optional:\n    npm install --global @arbol-ai/cli\n'
    );
    process.exit(1);
  }
};

/** Windows cannot replace a program while it runs, so `arbol upgrade` runs from a copy. */
const outside = (program) => {
  const folder = mkdtempSync(join(tmpdir(), 'arbol-upgrade-'));
  const copy = join(folder, 'arbol.exe');
  copyFileSync(program, copy);
  process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
  return copy;
};

const program = windows && args.includes('upgrade') ? outside(find()) : find();
const child = spawn(program, args, { stdio: 'inherit', env: { ...process.env, ARBOL_LAUNCHER: __filename } });

// Whoever stops this stops the program, which says what was done and with what code it all ends.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => child.kill(signal));
}
child.on('error', (error) => {
  process.stderr.write(`Error: The Arbol CLI could not start: ${error.message}\n`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = code ?? 128 + (constants.signals[signal] ?? 0);
});
