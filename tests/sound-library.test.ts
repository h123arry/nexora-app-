import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('reusable sound publishing validates ownership, audio type, size, duration and creator rights', async () => {
  const source = await read('src/services/firebase/soundLibraryService.ts');
  const storage = await read('src/services/firebase/storageService.ts');
  assert.ok(storage.includes("options.metadata?.purpose !== 'sound'"), 'sound uploads must not fall back to Firebase Storage');
  for (const token of ['requireOwner(input.uid)', 'validateSound(input.file, input.durationSeconds)', 'rightsConfirmed !== true', 'MAX_SOUND_BYTES = 50 * 1024 * 1024', 'MAX_SOUND_SECONDS = 30 * 60', "status: 'draft'", "status: 'published'", "metadata: { purpose: 'sound' }", 'creatorUsername', 'creatorAvatar']) {
    assert.ok(source.includes(token), token);
  }
});

test('published sound audio is served through authenticated, owner-bound R2 delivery', async () => {
  const server = await read('server.ts');
  assert.ok(server.includes("metadata.purpose)"));
  assert.ok(server.includes("'group-photo', 'sound'"));
  assert.ok(server.includes("soundMediaRouter.get('/:soundId/audio'"));
  assert.ok(server.includes("asset?.purpose !== 'sound'"));
  assert.ok(server.includes("asset?.storageProvider !== 'r2'"));
  assert.ok(server.includes("asset.storagePath !== `users/${sound.ownerId}/media/${sound.audioMediaId}`"));
});

test('sound catalogue discovery avoids billing-gated composite indexes', async () => {
  const [service, indexes, workflow] = await Promise.all([
    read('src/services/firebase/soundLibraryService.ts'),
    read('firestore.indexes.json'),
    read('.github/workflows/deploy-production-founding-members.yml'),
  ]);
  assert.ok(service.includes("where('status', '==', 'published')"));
  assert.ok(!service.includes("orderBy('createdAt'"));
  assert.ok(!JSON.parse(indexes).indexes.some((index: { collectionGroup: string }) => index.collectionGroup === 'sounds'));
  assert.ok(workflow.includes('gcloud billing projects describe'));
  assert.ok(workflow.includes('reason=billing_disabled'));
});

test('public sound pagination is newest-first, authenticated and filters drafts on the server', async () => {
  const [service, server] = await Promise.all([
    read('src/services/firebase/soundLibraryService.ts'),
    read('server.ts'),
  ]);
  assert.ok(service.includes("apiRequestUrl(`/api/sounds?${params.toString()}`)"));
  assert.ok(service.includes("Authorization: `Bearer ${token}`"));
  assert.ok(server.includes("soundMediaRouter.use(requireFirebaseUser)"));
  assert.ok(server.includes("soundMediaRouter.get('/', async (req, res) =>"));
  assert.ok(server.includes(".orderBy('createdAt', 'desc')"));
  assert.ok(server.includes("item.get('status') === 'published'"));
  assert.ok(server.includes("nextCursor: snapshot.docs.length > pageSize"));
});

test('sound catalogue Firestore rules preserve immutable creator ownership and public-only discovery', async () => {
  const rules = await read('firestore.rules');
  assert.match(rules, /match \/sounds\/\{soundId\}/);
  assert.match(rules, /resource\.data\.status == 'published' \|\| resource\.data\.ownerId == request\.auth\.uid/);
  assert.match(rules, /request\.resource\.data\.ownerId == resource\.data\.ownerId/);
  assert.match(rules, /hasOnly\(\['audioPath', 'audioMediaId', 'status', 'updatedAt'\]\)/);
  assert.match(rules, /request\.resource\.data\.rightsConfirmedAt == request\.time/);
  assert.ok(rules.includes('function validPostSoundAttribution()'));
});

test('Studio imports, browses and applies community sounds with source attribution on published posts', async () => {
  const [studio, library, app, player] = await Promise.all([
    read('src/components/NexoraStudio.tsx'),
    read('src/components/NexoraSoundLibrary.tsx'),
    read('src/App.tsx'),
    read('src/components/NexoraVideoPlayer.tsx'),
  ]);
  assert.ok(studio.includes('addSoundtrackFile(file)'));
  assert.ok(studio.includes('NexoraSoundLibrary'));
  assert.ok(library.includes('Publish sound for everyone'));
  assert.ok(library.includes('Use sound'));
  assert.ok(app.includes('soundCreatorUsername: sound?.creatorUsername'));
  assert.ok(player.includes("nexora:open-sound"));
});
