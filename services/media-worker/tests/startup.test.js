import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('media worker startup resolves the actual src entrypoint in local and Cloud Run execution', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
  const entrypoint = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(packageJson.scripts.start, /functions-framework --source=src --target=processMedia --port=8080/);
  assert.match(dockerfile, /CMD \["npm","start"\]/);
  assert.match(entrypoint, /http\('processMedia'/);
});
