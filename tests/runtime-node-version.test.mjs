import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('production Docker stages and root npm metadata use the supported Node 24 runtime', async () => {
  const [pkg, lock, docker, workflow, validator] = await Promise.all([
    readFile(new URL('../package.json', import.meta.url), 'utf8').then(JSON.parse),
    readFile(new URL('../package-lock.json', import.meta.url), 'utf8').then(JSON.parse),
    readFile(new URL('../Dockerfile', import.meta.url), 'utf8'),
    readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'),
    readFile(new URL('../scripts/validate-deployment.mjs', import.meta.url), 'utf8'),
  ]);
  assert.equal(pkg.engines?.node, '>=24.12.0');
  assert.equal(lock.packages?.['']?.engines?.node, '>=24.12.0');
  assert.equal((docker.match(/FROM node:24\.12\.0-bookworm-slim/g) || []).length, 2);
  assert.match(workflow, /node-version:\s*24\.12\.0/);
  assert.doesNotMatch(docker, /FROM node:22-/);
  assert.match(validator, /rootPackage\?\.engines\?\.node !== '>=24\.12\.0'/);
  assert.match(validator, /functionsPackage\?\.engines\?\.node !== '22'/);
});
