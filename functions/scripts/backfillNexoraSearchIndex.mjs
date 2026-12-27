import { createHash } from 'node:crypto';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { syncUniversalSearchRecord } from '../lib/universalSearch.js';

const PROJECT_ID = 'nexora-prod-voiceharrison';
const DATABASE_ID = 'default';
const MAX_BACKFILL_DOCUMENTS = 5000;
const BATCH_SIZE = 100;
const SOURCES = [
  'users', 'posts', 'pages', 'communities', 'liveSessions',
  'circlePosts', 'circleEvents', 'circlePolls', 'circleAnnouncements',
  'pageServices', 'pageUpdates',
];
const COLLECTIONS = {
  circlePosts: 'posts',
  circleEvents: 'events',
  circlePolls: 'polls',
  circleAnnouncements: 'announcements',
  pageServices: 'services',
  pageUpdates: 'channelUpdates',
};
const GROUP_SOURCES = new Set(Object.keys(COLLECTIONS));
const EXPECTED_PROJECT = process.env.NEXORA_PRODUCTION_PROJECT_ID || PROJECT_ID;
if (EXPECTED_PROJECT !== PROJECT_ID || process.env.GCLOUD_PROJECT !== PROJECT_ID) {
  throw new Error('Refusing to run: the active Google Cloud project is not the pinned NEXORA production project.');
}
if ((process.env.FIRESTORE_DATABASE_ID || DATABASE_ID) !== DATABASE_ID) {
  throw new Error('Refusing to run: the Firestore database is not the pinned production database.');
}

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const db = getFirestore(app, DATABASE_ID);
const progressRef = db.collection('searchIndexBackfillJobs').doc('nexora-production-v1');
const parentCache = new Map();

function collectionFor(source) {
  return GROUP_SOURCES.has(source)
    ? db.collectionGroup(COLLECTIONS[source])
    : db.collection(source);
}

async function countSource(source) {
  const snapshot = await collectionFor(source).count().get();
  return snapshot.data().count;
}

async function getParent(path) {
  if (!parentCache.has(path)) {
    const snapshot = await db.doc(path).get();
    parentCache.set(path, snapshot.exists ? snapshot.data() : undefined);
  }
  return parentCache.get(path);
}

async function syncDocument(source, document) {
  const data = document.data();
  const segments = document.ref.path.split('/');
  if (GROUP_SOURCES.has(source)) {
    const expectedRoot = source.startsWith('circle') ? 'communities' : 'pages';
    if (segments.length !== 4 || segments[0] !== expectedRoot) return false;
    const parent = await getParent(expectedRoot + '/' + segments[1]);
    const kind = source === 'circleEvents' ? 'event'
      : source === 'circlePolls' ? 'poll'
        : source === 'circleAnnouncements' ? 'announcement'
          : source === 'circlePosts' ? 'post'
            : source === 'pageServices' ? 'service' : 'update';
    await syncUniversalSearchRecord(db, kind, document.id, document.ref.path, data, parent);
    return true;
  }

  const kind = source === 'users' ? 'person'
    : source === 'pages' ? 'page'
      : source === 'communities' ? 'circle'
        : source === 'liveSessions' ? 'live'
          : (data.videoUrl || data.mediaType === 'video' || data.type === 'video') ? 'video' : 'post';
  if (source === 'posts') {
    const staleKind = kind === 'video' ? 'post' : 'video';
    const staleId = staleKind + '_' + createHash('sha256').update(document.ref.path).digest('hex');
    const staleRef = db.collection('searchIndex').doc(staleId);
    const staleSnapshot = await staleRef.get();
    if (staleSnapshot.exists) await staleRef.delete();
  }
  await syncUniversalSearchRecord(db, kind, document.id, document.ref.path, data);
  return true;
}

async function run() {
  const previous = await progressRef.get();
  const saved = previous.data() || {};
  if (saved.status === 'complete') {
    console.log('NEXORA production search index backfill is already complete.', JSON.stringify(saved.summary || {}));
    return;
  }

  let estimatedTotal = Number(saved.estimatedTotal) || 0;
  if (saved.status !== 'running' || !estimatedTotal) {
    const counts = {};
    for (const source of SOURCES) {
      counts[source] = await countSource(source);
      console.log('[preflight]', source, counts[source]);
    }
    estimatedTotal = Object.values(counts).reduce((sum, count) => sum + count, 0);
    console.log('[preflight] total source documents:', estimatedTotal);
    if (estimatedTotal > MAX_BACKFILL_DOCUMENTS) {
      throw new Error(`Safe free-tier backfill limit exceeded: ${estimatedTotal} source documents; limit is ${MAX_BACKFILL_DOCUMENTS}. No index writes were started.`);
    }
    await progressRef.set({
      status: 'running',
      projectId: PROJECT_ID,
      databaseId: DATABASE_ID,
      version: 1,
      estimatedTotal,
      sourceCounts: counts,
      sourceIndex: 0,
      cursor: null,
      processedTotal: 0,
      sourceProcessed: 0,
      startedAt: new Date(),
      updatedAt: new Date(),
    }, { merge: true });
  }

  const current = (await progressRef.get()).data() || {};
  let sourceIndex = Math.max(0, Math.min(SOURCES.length, Number(current.sourceIndex) || 0));
  let cursor = typeof current.cursor === 'string' ? current.cursor : null;
  let processedTotal = Math.max(0, Number(current.processedTotal) || 0);
  let sourceProcessed = Math.max(0, Number(current.sourceProcessed) || 0);
  const summary = { ...((current.summary && typeof current.summary === 'object') ? current.summary : {}) };

  for (; sourceIndex < SOURCES.length; sourceIndex++) {
    const source = SOURCES[sourceIndex];
    let queryCursor = cursor;
    let processedInSource = sourceProcessed;
    console.log('[backfill] starting', source, queryCursor ? 'from saved cursor' : 'from beginning');

    while (true) {
      let query = collectionFor(source).orderBy(FieldPath.documentId()).limit(BATCH_SIZE);
      if (queryCursor) {
        if (GROUP_SOURCES.has(source)) {
          const previousDocument = await db.doc(queryCursor).get();
          if (!previousDocument.exists) throw new Error(`Saved cursor for ${source} is stale. Refusing to skip source documents.`);
          query = query.startAfter(previousDocument);
        } else {
          const previousDocument = await db.collection(source).doc(queryCursor).get();
          if (!previousDocument.exists) throw new Error(`Saved cursor for ${source} is stale. Refusing to skip source documents.`);
          query = query.startAfter(previousDocument);
        }
      }

      const snapshot = await query.get();
      let processedBatch = 0;
      for (const document of snapshot.docs) {
        if (await syncDocument(source, document)) {
          processedBatch++;
          processedInSource++;
          processedTotal++;
        }
      }

      const nextCursor = snapshot.size === BATCH_SIZE
        ? (GROUP_SOURCES.has(source) ? snapshot.docs[snapshot.docs.length - 1].ref.path : snapshot.docs[snapshot.docs.length - 1].id)
        : null;

      await progressRef.set({
        status: 'running',
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        version: 1,
        estimatedTotal,
        sourceIndex,
        source,
        cursor: nextCursor,
        processedTotal,
        sourceProcessed: processedInSource,
        updatedAt: new Date(),
      }, { merge: true });

      console.log('[backfill]', source, 'batch=', snapshot.size, 'indexed=', processedBatch, 'sourceTotal=', processedInSource, 'overall=', processedTotal);
      if (!nextCursor) break;
      queryCursor = nextCursor;
    }

    summary[source] = processedInSource;
    cursor = null;
    sourceProcessed = 0;
    await progressRef.set({
      sourceIndex: sourceIndex + 1,
      cursor: null,
      sourceProcessed: 0,
      summary,
      updatedAt: new Date(),
    }, { merge: true });
    console.log('[backfill] completed', source, processedInSource);
  }

  const kinds = ['person', 'post', 'video', 'page', 'circle', 'live', 'event', 'service', 'update', 'poll', 'announcement'];
  const indexedCounts = {};
  for (const kind of kinds) {
    const count = await db.collection('searchIndex').where('kind', '==', kind).count().get();
    indexedCounts[kind] = count.data().count;
  }
  const finalSummary = { sourceDocumentsProcessed: processedTotal, estimatedSourceDocuments: estimatedTotal, indexedCounts };
  await progressRef.set({
    status: 'complete',
    summary: finalSummary,
    completedAt: new Date(),
    updatedAt: new Date(),
  }, { merge: true });
  console.log('NEXORA production search index backfill completed.', JSON.stringify(finalSummary));
}

run().catch(error => {
  console.error('NEXORA production search index backfill failed safely.', error);
  process.exitCode = 1;
});
