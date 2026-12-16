import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('open profile-grid viewer resolves its selected post from the latest Spark-aware profile projection', async () => {
  const source = await readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8');
  assert.match(source, /const selectedGridPostForViewer = selectedGridPost\\s*\\?\\s*myPosts\\.find\\(post => post\\.id === selectedGridPost\\.id\\) \\|\\| selectedGridPost\\s*:\\s*null/);
  assert.match(source, /initialPost=\\{selectedGridPostForViewer\\}/);
  assert.match(source, /isLikedByUser: userSparks\\.includes\\(post\\.id\\)/);
});
