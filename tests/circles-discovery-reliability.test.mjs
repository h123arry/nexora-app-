import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Circles separates loading, failed, and empty discovery states', async () => {
  const source = await readFile(new URL('../src/components/CirclesView.tsx', import.meta.url), 'utf8');
  assert.match(source, /circlesError \? \(/);
  assert.match(source, /isLoadingCircles \? \(/);
  assert.match(source, /filteredCircles\.length === 0 \? \(/);
  assert.match(source, /aria-label="Loading Circles"/);
});

test('Circles retry reruns the real public list query and clears stale errors', async () => {
  const source = await readFile(new URL('../src/components/CirclesView.tsx', import.meta.url), 'utf8');
  assert.match(source, /circlesReloadKey/);
  assert.match(source, /setCirclesReloadKey\(value => value \+ 1\)/);
  assert.match(source, /CommunityService\.listPublicCommunities\(currentUser\.id\)/);
  assert.match(source, /setCirclesError\(null\)/);
});

test('Circle filters use the restrained NEXORA purple active state', async () => {
  const source = await readFile(new URL('../src/components/CirclesView.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /border-pink-500 text-pink-400/);
  assert.match(source, /border-violet-400 text-white/);
});


test('Circle chat preserves Firestore message IDs as stable list keys', async () => {
  const component = await readFile(new URL('../src/components/CirclesView.tsx', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/services/firebase/communityService.ts', import.meta.url), 'utf8');
  assert.match(service, /id: message\.id/);
  assert.match(component, /chatMessages\.map\(msg =>/);
  assert.match(component, /<div key=\{msg\.id\}/);
});
