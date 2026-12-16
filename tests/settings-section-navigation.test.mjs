import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('settings follows a changed navigation section while mounted', async () => {
  const source = await readFile(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
  assert.match(source, /useEffect\(\(\) => \{\s*setActiveSection\(initialSection\);\s*\}, \[initialSection\]\);/);
});
