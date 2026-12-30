import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('production deployment includes critical live messaging, account lifecycle and direct-call functions', async () => {
  const workflow = await readFile(new URL('../.github/workflows/deploy-production-founding-members.yml', import.meta.url), 'utf8');
  const allowlist = workflow.slice(workflow.indexOf('--only functions:') + 7).split('--config firebase.json')[0].replaceAll('\\' + String.fromCharCode(10), '').replaceAll(String.fromCharCode(10), ' ').trim();
  assert.ok(allowlist.startsWith('functions:'), 'production workflow must declare an explicit Firebase deployment allowlist');
  assert.ok(workflow.includes('--project=nexora-prod-voiceharrison'), 'production Functions deployment must pin the Firebase project ID explicitly');
  const firebaseRc = JSON.parse(await readFile(new URL('../.firebaserc', import.meta.url), 'utf8'));
  assert.equal(firebaseRc.projects?.production, 'nexora-prod-voiceharrison', 'production alias must resolve to the pinned production project');
  assert.ok(workflow.includes('firebase-tools@15.33.0 use production'), 'Functions deployment must select the production alias before discovery');
  for (const name of [
    'createGroupChat',
    'processAccountLifecycleRequest',
    'recordAccountSecurityEvent',
    'startDirectCall',
    'respondToDirectCall',
    'endDirectCall',
    'getDirectCallToken',
    'recordPublicVideoView',
    'recordPublicTextPostView',
    'getPostViewAnalytics',
    'searchNexora',
    'searchNexoraDirectory',
    'backfillNexoraSearchIndex',
    'indexPublicPostForSearch',
    'indexPublicProfileForSearch',
    'indexPageForSearch',
    'indexCircleForSearch',
    'indexLiveRoomForSearch',
    'indexCirclePostForSearch',
    'indexCirclePollForSearch',
    'indexCircleAnnouncementForSearch',
    'indexCircleEventForSearch',
    'indexPageServiceForSearch',
    'indexPageChannelUpdateForSearch',
  ]) assert.ok(allowlist.includes(`functions:${name}`), `missing production deployment for ${name}`);

  for (const source of [
    'functions/src/groupChats.ts',
    'functions/src/accountDeletionWorker.ts',
    'functions/src/accountDeletionPolicy.ts',
    'functions/src/accountSecurity.ts',
    'functions/src/accountSecurityNotifications.ts',
    'functions/src/directCallTransport.ts',
    'functions/src/directCallPolicy.ts',
    'functions/src/directCallPushPolicy.ts',
    'functions/src/videoWatchAnalytics.ts',
    'functions/src/videoWatchAnalyticsPolicy.ts',
    'functions/src/postViewAnalytics.ts',
    'functions/src/postViewAnalyticsPolicy.ts',
    'functions/src/universalSearch.ts',
    'functions/src/directorySearch.ts',
  ]) assert.ok(workflow.includes(`- '${source}'`), `missing production deployment trigger for ${source}`);

  for (const name of ['createGroupChat', 'processAccountLifecycleRequest', 'startDirectCall', 'getDirectCallToken']) {
    assert.ok(workflow.includes(name), `missing post-deploy verification for ${name}`);
  }
});

test('production deployment never auto-enables Google Cloud APIs or changes billing', async () => {
  const workflow = await readFile(new URL('../.github/workflows/deploy-production-founding-members.yml', import.meta.url), 'utf8');
  assert.ok(workflow.includes('google-github-actions/setup-gcloud@v2'), 'production API preflight must use the authenticated gcloud CLI');
  assert.ok(workflow.includes('gcloud services list --enabled'), 'production deployment must inspect enabled APIs before invoking Firebase deploy');
  assert.ok(workflow.includes('No APIs were enabled and billing was not changed.'), 'skipped deployments must explicitly preserve project APIs and billing');
  assert.ok(!workflow.includes('gcloud services enable'), 'production deployment must never enable Google Cloud APIs');
});
