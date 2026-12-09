import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Wallet, Coins, Zap, History, ShieldCheck, RefreshCw,
  ArrowDownLeft, ArrowUpRight, AlertCircle,
} from 'lucide-react';
import type { User } from '../types';
import { getNexWalletSnapshot, type NexWalletSnapshot } from '../services/nexWalletService';

interface WalletViewProps { currentUser: User }

function formatUnits(value: unknown): string {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value.toLocaleString()
    : '0';
}

function formatDate(value: string | null): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}

export default function WalletView({ currentUser }: WalletViewProps) {
  const [snapshot, setSnapshot] = useState<NexWalletSnapshot | null>(null);
  const [snapshotOwnerId, setSnapshotOwnerId] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshWallet = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const requestedOwnerId = currentUser.id;
    setLoading(true);
    setError(null);
    try {
      const result = await getNexWalletSnapshot();
      if (sequence !== requestSequence.current) return;
      setSnapshot(result);
      setSnapshotOwnerId(requestedOwnerId);
    } catch {
      if (sequence === requestSequence.current) {
        setError('Couldn’t load your wallet. Check your connection and try again.');
      }
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [currentUser.id]);

  useEffect(() => {
    // Invalidate any in-flight response from the previous signed-in account.
    requestSequence.current += 1;
    setSnapshot(null);
    setSnapshotOwnerId(null);
    void refreshWallet();
    return () => { requestSequence.current += 1; };
  }, [refreshWallet]);

  // Never render a wallet snapshot captured for a different account.
  const visibleSnapshot = snapshotOwnerId === currentUser.id ? snapshot : null;

  const sparks = typeof currentUser.sparks === 'number' && Number.isFinite(currentUser.sparks)
    ? currentUser.sparks.toLocaleString()
    : '0';

  return (
    <main className="nx-page-shell mx-auto w-full max-w-4xl space-y-6 px-4 pb-28 pt-6 sm:px-6 sm:pb-12" aria-labelledby="wallet-title">
      <header className="flex flex-col gap-3 rounded-2xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-5 text-left sm:flex-row sm:items-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--nx-edge)] bg-[var(--nx-surface-2)] text-[var(--nx-violet-bright)]"><Wallet aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[var(--nx-muted)]">Your account</p>
          <h1 id="wallet-title" className="text-xl font-bold text-white">Nexora Wallet</h1>
          <p className="mt-1 text-sm text-[var(--nx-muted)]">Your NEX balance is shown here.</p>
        </div>
        <button type="button" onClick={() => void refreshWallet()} disabled={loading} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--nx-edge)] px-3 text-sm font-semibold text-white transition hover:bg-[var(--nx-surface-2)] disabled:opacity-50" aria-label="Refresh wallet">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </header>

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Current balances">
        <article className="rounded-2xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-5 text-left">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--nx-muted)]"><Coins className="h-4 w-4 text-[var(--nx-violet-bright)]" aria-hidden="true" />Nex Coin balance</h2>
          <p className="mt-5 text-3xl font-bold tracking-tight text-white">{loading ? '…' : visibleSnapshot?.unlimitedGiftSpending ? 'Unlimited' : visibleSnapshot ? formatUnits(visibleSnapshot.availableBalance) : '—'}<span className="ml-2 text-base text-[var(--nx-muted)]">{visibleSnapshot?.unlimitedGiftSpending ? 'Gift testing' : 'NEX'}</span></p>
          <p className="mt-2 text-xs text-[var(--nx-muted)]">{visibleSnapshot?.unlimitedGiftSpending ? 'Founder QA access: unlimited GiftVerse purchases and sending. Your real NEX ledger is unchanged.' : 'Available to spend'}</p>
        </article>
        <article className="rounded-2xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-5 text-left">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--nx-muted)]"><Zap className="h-4 w-4 text-[var(--nx-violet-bright)]" aria-hidden="true" />Sparks</h2>
          <p className="mt-5 text-3xl font-bold tracking-tight text-white">{sparks}<span className="ml-2 text-base text-[var(--nx-muted)]">Sparks</span></p>
          <p className="mt-2 text-xs text-[var(--nx-muted)]">Separate from your NEX balance</p>
        </article>
      </section>

      {visibleSnapshot?.currencyInfo && (
        <section className="rounded-2xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-5 text-left" aria-labelledby="nex-bundles-title">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[var(--nx-muted)]">NEX reference value</p><h2 id="nex-bundles-title" className="mt-1 text-xl font-bold text-white">${(visibleSnapshot.currencyInfo.referenceUsdCentsPerUnit / 100).toFixed(2)} per NEX</h2><p className="mt-1 text-xs text-[var(--nx-muted)]">Reference value only. Local checkout prices may vary with payment fees and exchange rates.</p></div><span className="rounded-full border border-[var(--nx-edge)] px-3 py-1 text-xs text-[var(--nx-muted)]">NEX bundles</span></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {visibleSnapshot.currencyInfo.bundles.map(bundle => <article key={bundle.id} className="rounded-xl border border-[var(--nx-edge)] bg-[var(--nx-surface-2)] p-3"><p className="text-lg font-bold text-white">{bundle.units} NEX</p><p className="mt-1 text-sm text-[var(--nx-violet-bright)]">${(bundle.priceUsdCents / 100).toFixed(2)}</p><button type="button" disabled={!visibleSnapshot.currencyInfo?.checkoutEnabled} className="mt-3 w-full rounded-lg border border-[var(--nx-edge)] px-2 py-2 text-xs font-semibold text-[var(--nx-muted)] disabled:cursor-not-allowed disabled:opacity-60">Checkout unavailable</button></article>)}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--nx-muted)]">NEX bundle checkout is not activated yet. No payment will be requested until the payment provider is configured and verified.</p>
        </section>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-left">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
          <p className="text-sm text-[var(--nx-muted)]">{error}</p>
        </div>
      )}

      {visibleSnapshot && (
        <section className="grid gap-3 sm:grid-cols-2" aria-label="Wallet totals">
          <div className="rounded-xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-4 text-left">
            <p className="text-xs text-[var(--nx-muted)]">Total received</p>
            <p className="mt-1 text-lg font-semibold text-white">{formatUnits(visibleSnapshot.lifetimeCredited)} NEX</p>
          </div>
          <div className="rounded-xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-4 text-left">
            <p className="text-xs text-[var(--nx-muted)]">Total spent</p>
            <p className="mt-1 text-lg font-semibold text-white">{formatUnits(visibleSnapshot.lifetimeDebited)} NEX</p>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[var(--nx-edge)] bg-[var(--nx-surface)] p-5 text-left" aria-labelledby="ledger-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="ledger-title" className="flex items-center gap-2 text-sm font-semibold text-white"><History className="h-4 w-4 text-[var(--nx-violet-bright)]" aria-hidden="true" />Wallet history</h2>
          <span className="text-xs text-[var(--nx-muted)]">Your latest activity</span>
        </div>
        {loading ? (
          <p className="mt-4 text-sm text-[var(--nx-muted)]">Loading your activity…</p>
        ) : visibleSnapshot?.transactions.length ? (
          <ul className="mt-3 divide-y divide-[var(--nx-edge)]">
            {visibleSnapshot.transactions.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--nx-surface-2)] text-[var(--nx-violet-bright)]">
                  {entry.direction === 'credit' ? <ArrowDownLeft className="h-4 w-4" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{entry.description || 'Wallet update'}</p>
                  <p className="mt-0.5 text-xs text-[var(--nx-muted)]">{formatDate(entry.createdAt)}</p>
                </div>
                <p className={`shrink-0 text-sm font-semibold ${entry.direction === 'credit' ? 'text-emerald-400' : 'text-white'}`}>
                  {entry.direction === 'credit' ? '+' : '−'}{formatUnits(entry.units)} NEX
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 rounded-xl border border-[var(--nx-edge)] bg-[var(--nx-surface-2)] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-white"><ShieldCheck className="h-4 w-4 text-[var(--nx-violet-bright)]" aria-hidden="true" />Your wallet is ready</div>
            <p className="mt-2 text-sm leading-relaxed text-[var(--nx-muted)]">Your balance is currently zero. NEX top-ups are not available yet; once enabled, you can use your balance to collect or send gifts.</p>
          </div>
        )}
      </section>
    </main>
  );
}
