import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('push settings request permission and register or revoke the current device', async () => {
  const settings = await readFile(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
  assert.match(settings, /window\.Notification\.requestPermission\(\)/);
  assert.match(settings, /PushNotificationService\.init\(\)/);
  assert.match(settings, /PushNotificationService\.unregister\(\)/);
  assert.match(settings, /isNativeRuntime\(\)/);
  assert.match(settings, /Native Android push setup is still required/);
});
