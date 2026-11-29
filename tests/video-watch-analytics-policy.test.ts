import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { acceptedWatchCredit, shouldCountPublicVideoView } from '../functions/src/videoWatchAnalyticsPolicy';
import { getPublicVideoViewRetryDelayMs } from '../src/services/videoViewRetryPolicy';

test('credits plausible forward playback using server elapsed time',()=>{
 assert.equal(acceptedWatchCredit({elapsedSeconds:5,previousPositionSeconds:10,nextPositionSeconds:15}),5);
 assert.equal(acceptedWatchCredit({elapsedSeconds:20,previousPositionSeconds:0,nextPositionSeconds:18}),15);
});
test('rejects seeks, rewinds, paused gaps and impossible progress',()=>{
 for(const input of [
  {elapsedSeconds:1,previousPositionSeconds:0,nextPositionSeconds:1},
  {elapsedSeconds:40,previousPositionSeconds:0,nextPositionSeconds:40},
  {elapsedSeconds:5,previousPositionSeconds:10,nextPositionSeconds:0},
  {elapsedSeconds:5,previousPositionSeconds:0,nextPositionSeconds:30},
  {elapsedSeconds:5,previousPositionSeconds:4,nextPositionSeconds:4},
  {elapsedSeconds:NaN,previousPositionSeconds:0,nextPositionSeconds:5},
 ]) assert.equal(acceptedWatchCredit(input),0);
});

test('counts qualified public views including creator playback once per daily marker',()=>{
 const base={viewerId:'viewer-1',creatorId:'creator-1',audience:'public',creditedSeconds:5,alreadyCounted:false};
 assert.equal(shouldCountPublicVideoView(base),true);
 assert.equal(shouldCountPublicVideoView({...base,viewerId:'creator-1'}),true);
 assert.equal(shouldCountPublicVideoView({...base,audience:'followers'}),false);
 assert.equal(shouldCountPublicVideoView({...base,creditedSeconds:0}),false);
 assert.equal(shouldCountPublicVideoView({...base,alreadyCounted:true}),false);
});


test('backs off failed public view writes and caps the retry delay', () => {
  assert.equal(getPublicVideoViewRetryDelayMs(1), 15_000);
  assert.equal(getPublicVideoViewRetryDelayMs(2), 30_000);
  assert.equal(getPublicVideoViewRetryDelayMs(3), 60_000);
  assert.equal(getPublicVideoViewRetryDelayMs(6), 5 * 60_000);
  assert.equal(getPublicVideoViewRetryDelayMs(100), 5 * 60_000);
  assert.equal(getPublicVideoViewRetryDelayMs(Number.NaN), 15_000);
});


test('video view transactions complete daily aggregate reads before their first writes', async () => {
  const source = await readFile(new URL('../functions/src/videoWatchAnalytics.ts', import.meta.url), 'utf8');
  const publicView = source.slice(source.indexOf('export const recordPublicVideoView'));
  const dailyRead = publicView.indexOf('const dailySnap = await tx.get(dailyRef)');
  const markerWrite = publicView.indexOf('tx.update(postViewerRef, marker)');
  const postWrite = publicView.indexOf('tx.update(postRef, {');
  assert.ok(dailyRead >= 0 && markerWrite > dailyRead && postWrite > dailyRead,
    'Firestore transaction reads must finish before viewer-marker and post-counter writes');

  const heartbeat = source.slice(source.indexOf('export const recordVideoWatchHeartbeat'), source.indexOf('export const recordPublicVideoView'));
  const dailySnapshotRead = heartbeat.indexOf('tx.get(postDailyRef)');
  const firstHeartbeatWrite = heartbeat.indexOf('tx.create(sessionRef');
  assert.ok(dailySnapshotRead >= 0 && firstHeartbeatWrite > dailySnapshotRead,
    'watch-heartbeat daily aggregate reads must precede session writes');
});
