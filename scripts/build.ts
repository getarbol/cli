import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

/** dist/index.js, an ES module for Node.js whose dependencies are installed beside it, named with the package's version. */
const root = resolve(import.meta.dir, '..');
const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf-8')) as { version: string };
const result = await Bun.build({
  entrypoints: [resolve(root, 'src/index.ts')],
  outdir: resolve(root, 'dist'),
  target: 'node',
  format: 'esm',
  packages: 'external',
  define: { ARBOL_CLI_VERSION: JSON.stringify(version) },
});
if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}
