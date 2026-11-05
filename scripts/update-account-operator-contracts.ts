import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repository, extra] = process.argv.slice(2);
if (!repository || extra) {
  throw new Error('Usage: bun scripts/update-account-operator-contracts.ts <account-repository>');
}
const owner = resolve(repository);
const source = 'src/api/connections/operations.ts';
const revision = execFileSync('git', ['-C', owner, 'rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim();
if (execFileSync('git', ['-C', owner, 'status', '--porcelain'], { encoding: 'utf-8' }).trim()) {
  throw new Error('Capture operator contracts only from a clean owner checkout');
}
// Building the manifest declares contracts; no operation handler or provider request is executed.
const { app } = await import(pathToFileURL(resolve(owner, 'src/api/app.ts')).href);
const wanted = [
  ['createConnection', 'create'],
  ['updateConnection', 'update'],
  ['deleteConnection', 'delete'],
  ['discoverConnectionTools', 'discover'],
  ['refreshConnectionTools', 'refresh-tools'],
] as const;
const operations = wanted.map(([operationId, verb]) => {
  const operation = app.operations[operationId];
  if (
    operation.visibility !== 'internal' ||
    JSON.stringify(operation.actorKinds) !== '["user"]' ||
    operation.scope !== 'account:connections:operate' ||
    !operation.http?.path.startsWith('/v1/connections') ||
    !operation.input
  ) {
    throw new Error(`${operationId}: review the owner's staff-only REST boundary`);
  }
  return {
    operationId,
    name: `account.connections.${verb === 'refresh-tools' ? 'refreshTools' : verb}`,
    command: `account connections ${verb}`,
    title: operation.title,
    description: operation.description,
    input: operation.input,
    http: operation.http,
    effect: operation.effect,
    actorKinds: operation.actorKinds,
    scope: operation.scope,
    maxOutputBytes: operation.maxOutputBytes ?? 1024 * 1024,
  };
});
const contract = {
  source: `project-arbol-account/${source}`,
  sourceCommit: revision,
  sourceSha256: new Bun.CryptoHasher('sha256').update(await readFile(resolve(owner, source))).digest('hex'),
  operations,
};
await writeFile(
  resolve(import.meta.dir, '../src/operator/account-connections.json'),
  `${JSON.stringify(contract, null, 2)}\n`
);
console.log(JSON.stringify({ sourceCommit: revision, operations: wanted.map(([name]) => name) }));
