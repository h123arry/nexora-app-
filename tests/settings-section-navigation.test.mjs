import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('settings follows a changed navigation section while mounted', async () => {
  const source = await readFile(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
  assert.match(source, /useEffect\(\(\) => \{\s*setActiveSection\(initialSection\);\s*\}, \[initialSection\]\);/);
});

test('crash recovery screen follows the midnight visual system and exposes accessible retry actions', async () => {
  const source = await readFile(new URL('../src/components/ErrorBoundary.tsx', import.meta.url), 'utf8');
  assert.match(source, /bg-\[#050914\]/);
  assert.match(source, /bg-\[#0B1424\]/);
  assert.match(source, /error-boundary-retry/);
  assert.match(source, /error-boundary-reset/);
  assert.match(source, /focus-visible:outline/);
});
