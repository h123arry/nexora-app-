import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('message requests are created only after server-side account, block and privacy checks', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/request'"), server.indexOf("app.use('/api/chat/request-action'"));
  assert.match(server, /app\.use\('\/api\/chat\/request', requireFirebaseUser, messageRequestHttpLimiter\)/);
  assert.match(route, /senderBlocked\.includes\(recipientId\) \|\| recipientBlocked\.includes\(senderId\)/);
  assert.match(route, /recipientPrivacy as Record<string, unknown>\)\.allowDms === false/);
  assert.match(route, /runTransaction/);
  assert.match(route, /status === 'pending' \|\| status === 'accepted' \|\| !status/);
  assert.match(route, /requestStatus: 'pending'/);
});

test('only the recipient can accept, decline or block a pending request', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/request-action'"), server.indexOf('const groupChatHttpLimiter'));
  assert.match(route, /chat\.get\('requestStatus'\) !== 'pending'/);
  assert.match(route, /chat\.get\('requesterId'\) === uid/);
  assert.match(route, /action === 'accept' \|\| action === 'block'/);
  assert.match(route, /requestStatus: action === 'accept' \? 'accepted' : 'declined'/);
  assert.match(route, /blockedUserIds: blockedLists\.blockedUserIds/);
  assert.match(route, /requestResolvedAt: FieldValue\.serverTimestamp\(\)/);
});

test('pending requests cannot be used to send ordinary messages before acceptance', async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /status == 'accepted'[\s\S]*status == 'pending'[\s\S]*chat\.get\('requesterId', ''\) == request\.auth\.uid[\s\S]*chat\.get\('requestMessageId', ''\) == messageId/);
  assert.match(rules, /recipientAllowsMessage\(chatId\)/);
});

test('privacy centre exposes a server-backed message-request permission instead of a fake audience selector', async () => {
  const privacy = await readFile(new URL('../src/components/PrivacySettingsModal.tsx', import.meta.url), 'utf8');
  assert.match(privacy, /Accept new message requests/);
  assert.match(privacy, /SettingsService\.updatePrivacy\(userId, \{ allowDms: next \}\)/);
  assert.match(privacy, /aria-checked=\{allowMessageRequests\}/);
  assert.doesNotMatch(privacy, /Who Can Message You/);
  assert.match(privacy, /Direct-message request permission and blocked accounts are saved to your NEXORA account and enforced by the messaging server/);
});
