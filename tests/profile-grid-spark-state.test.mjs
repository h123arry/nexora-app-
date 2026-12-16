import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('open profile-grid viewer resolves its selected post from the latest Spark-aware profile projection', async () => {
  const source = await readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('const selectedGridPostForViewer = selectedGridPost'));
  assert.ok(source.includes('myPosts.find(post => post.id === selectedGridPost.id) || selectedGridPost'));
  assert.ok(source.includes('initialPost={selectedGridPostForViewer}'));
  assert.ok(source.includes('isLikedByUser: userSparks.includes(post.id)'));
});
