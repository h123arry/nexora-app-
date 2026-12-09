import { createHash } from 'node:crypto';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { getFirebaseAdminApp, resolveFirestoreDatabaseId } from './runtimeConfig.js';
import { assertCallableSessionActive } from './callableSession.js';
import { hasUnlimitedGiftTestingAccess } from './giftTestingAccess.js';
import { findNexoraGift } from './giftCatalogPolicy.js';
import { applyNexBalanceEntries, buildNexTransferEntries } from './nexLedgerPolicy.js';

const db = getFirestore(getFirebaseAdminApp(), resolveFirestoreDatabaseId());
const PLATFORM_ACCOUNT = 'platform_treasury';

function safeCounter(value: unknown, label: string): number {
  if (value === undefined) return 0;
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new HttpsError('failed-precondition', `${label} is invalid. Contact support before retrying.`);
  }
  return value as number;
}
const validKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(value);

export const purchaseNexGift = onCall({ maxInstances: 20 }, async request => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to purchase a gift.');
  const testOnly = hasUnlimitedGiftTestingAccess(uid);
  await assertCallableSessionActive(db, uid, request.auth?.token?.auth_time);
  const giftId = request.data?.giftId;
  const idempotencyKey = request.data?.idempotencyKey;
  if (typeof giftId !== 'string' || !validKey(idempotencyKey)) {
    throw new HttpsError('invalid-argument', 'Gift purchase details are invalid.');
  }
  const gift = findNexoraGift(giftId);
  if (!gift) throw new HttpsError('not-found', 'This gift is no longer available.');
  if (gift.subscriptionExclusive) {
    throw new HttpsError('failed-precondition', 'This gift requires an eligible creator subscription.');
  }

  const requestId = createHash('sha256').update(uid + ':' + idempotencyKey).digest('hex');
  const transactionId = 'gift_purchase_' + requestId.slice(0, 40);
  const units = gift.priceNex;
  const walletRef = db.collection('nexWallets').doc(uid);
  const platformRef = db.collection('nexWallets').doc(PLATFORM_ACCOUNT);
  const requestRef = db.collection(testOnly ? 'giftTestingRequests' : 'nexLedgerRequests').doc('purchase_' + requestId);
  const transactionRef = db.collection('nexLedgerTransactions').doc(transactionId);
  const debitRef = db.collection('nexLedgerEntries').doc(transactionId + ':debit');
  const creditRef = db.collection('nexLedgerEntries').doc(transactionId + ':credit');
  const historyRef = walletRef.collection('transactions').doc(transactionId);
  const inventoryRef = db.collection('users').doc(uid).collection('giftInventory').doc(gift.id);

  try {
    return await db.runTransaction(async tx => {
      const [prior, wallet, platform, inventory] = await Promise.all([
        tx.get(requestRef), tx.get(walletRef), tx.get(platformRef), tx.get(inventoryRef),
      ]);
      if (prior.exists) {
        const data = prior.data() || {};
        if (data.uid !== uid || data.giftId !== gift.id) {
          throw new HttpsError('already-exists', 'This purchase key was already used.');
        }
        return { giftId: gift.id, quantity: Number(inventory.data()?.quantity || 1), replayed: true, status: 'owned' as const, testOnly: data.testOnly === true };
      }
      const oldQuantity = inventory.data()?.quantity ?? 0;
      if (!Number.isSafeInteger(oldQuantity) || oldQuantity < 0 || oldQuantity >= Number.MAX_SAFE_INTEGER) {
        throw new HttpsError('failed-precondition', 'Your gift collection needs support before it can be updated.');
      }
      const now = FieldValue.serverTimestamp();
      if (testOnly) {
        const oldTestQuantity = Number.isSafeInteger(inventory.data()?.testOnlyQuantity) ? inventory.data()?.testOnlyQuantity : 0;
        tx.set(inventoryRef, {
          giftId: gift.id, giftName: gift.name, image: gift.image, rarity: gift.rarity,
          animation: gift.animation, category: gift.category, priceNex: gift.priceNex,
          quantity: oldQuantity + 1, testOnlyQuantity: oldTestQuantity + 1, testOnly: true,
          firstPurchasedAt: inventory.data()?.firstPurchasedAt || now,
          updatedAt: now, lastPurchaseTransactionId: transactionId,
        }, { merge: true });
        tx.create(requestRef, { uid, giftId: gift.id, transactionId, units, testOnly: true, createdAt: now });
        tx.create(db.collection('giftTestingEvents').doc(transactionId), {
          transactionId, actorId: uid, giftId: gift.id, units, action: 'collection_purchase', createdAt: now,
        });
        return { giftId: gift.id, quantity: oldQuantity + 1, replayed: false, status: 'owned' as const, testOnly: true };
      }
      const balance = wallet.data()?.availableBalance ?? 0;
      const platformBalance = platform.data()?.availableBalance ?? 0;
      const walletLifetimeCredited = safeCounter(wallet.data()?.lifetimeCredited, 'Wallet lifetime credits');
      const walletLifetimeDebited = safeCounter(wallet.data()?.lifetimeDebited, 'Wallet lifetime debits');
      const platformLifetimeCredited = safeCounter(platform.data()?.lifetimeCredited, 'Platform lifetime credits');
      const platformLifetimeDebited = safeCounter(platform.data()?.lifetimeDebited, 'Platform lifetime debits');
      if (!Number.isSafeInteger(balance) || balance < units) {
        throw new HttpsError('failed-precondition', 'Your NEX balance is too low for this gift.');
      }
      if (!Number.isSafeInteger(platformBalance) || platformBalance < 0) {
        throw new HttpsError('failed-precondition', 'The platform wallet is temporarily unavailable.');
      }
      if (walletLifetimeDebited > Number.MAX_SAFE_INTEGER - units
        || platformLifetimeCredited > Number.MAX_SAFE_INTEGER - units) {
        throw new HttpsError('failed-precondition', 'NEX wallet totals exceed the safe integer range.');
      }
      const entries = buildNexTransferEntries({
        fromAccountId: uid, toAccountId: PLATFORM_ACCOUNT, units, transactionId,
        idempotencyKey: 'purchase_' + requestId,
      });
      const nextBalance = applyNexBalanceEntries(balance, entries, uid);
      const nextPlatform = applyNexBalanceEntries(platformBalance, entries, PLATFORM_ACCOUNT);
      const common = {
        transactionId, idempotencyKey: 'purchase_' + requestId, units, currency: 'NEX',
        type: 'gift_purchase', description: 'GIFTVERSE collection: ' + gift.name,
        actorId: uid, status: 'posted', createdAt: now,
      };
      tx.set(walletRef, {
        currency: 'NEX', availableBalance: nextBalance,
        lifetimeCredited: walletLifetimeCredited,
        lifetimeDebited: walletLifetimeDebited + units,
        schemaVersion: 1, updatedAt: now,
      }, { merge: true });
      tx.set(platformRef, {
        currency: 'NEX', availableBalance: nextPlatform,
        lifetimeCredited: platformLifetimeCredited + units,
        lifetimeDebited: platformLifetimeDebited,
        schemaVersion: 1, updatedAt: now,
      }, { merge: true });
      tx.create(debitRef, { ...common, ...entries[0] });
      tx.create(creditRef, { ...common, ...entries[1] });
      tx.create(transactionRef, {
        ...common, fromAccountId: uid, toAccountId: PLATFORM_ACCOUNT,
        entryIds: [entries[0].entryId, entries[1].entryId],
      });
      tx.create(requestRef, { uid, giftId: gift.id, transactionId, units, createdAt: now });
      tx.create(historyRef, { ...common, direction: 'debit', balanceAfter: nextBalance, counterpartyAccountId: PLATFORM_ACCOUNT });
      tx.set(inventoryRef, {
        giftId: gift.id, giftName: gift.name, image: gift.image, rarity: gift.rarity,
        animation: gift.animation, category: gift.category, priceNex: gift.priceNex,
        quantity: oldQuantity + 1, firstPurchasedAt: inventory.data()?.firstPurchasedAt || now,
        updatedAt: now, lastPurchaseTransactionId: transactionId,
      }, { merge: true });
      return { giftId: gift.id, quantity: oldQuantity + 1, replayed: false, status: 'owned' as const };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'The gift could not be purchased. No successful purchase was recorded.');
  }
});

export const getMyGiftInventory = onCall({ maxInstances: 20 }, async request => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to view your gift collection.');
  await assertCallableSessionActive(db, uid, request.auth?.token?.auth_time);
  const snapshot = await db.collection('users').doc(uid).collection('giftInventory').orderBy('updatedAt', 'desc').limit(500).get();
  return { items: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) };
});
