import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const profile = await readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8');

test('visited profiles receive the signed-in viewer Spark state', () => {
  const profileMount = app.slice(app.indexOf('<ProfileView'), app.indexOf('/>', app.indexOf('<ProfileView')));
  assert.match(profileMount, /userSparks=\{userSparks\}/);
  assert.doesNotMatch(profileMount, /userSparks=\{!viewedUser[\s\S]*?:\s*\[\]\}/);
});

test('profile post viewer projects the viewer Spark state onto every post', () => {
  assert.match(profile, /isLikedByUser:\s*userSparks\.includes\(post\.id\)/);
});
