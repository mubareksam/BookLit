import type { ServerDataShape } from './store';
import {
  diffIsEmpty,
  diffPartitions,
  diffSize,
  guardPartitions,
  partitionSummary,
  splitStore,
  type PartitionDiff,
  type StorePartitions,
} from './partitions';
import { durableProvider, type DurableLayout, type DurableProvider } from './db';
import { createRestProvider, hasRestConfig } from './restStore';

/**
 * The durable write path.
 *
 * Everything that can lose a reader's data lives here, and each line of defence
 * answers a failure that actually happened:
 *
 *  - **Read before write.** A process that never managed to read the database
 *    is marked blocked and refuses to write to it. An unreachable database must
 *    not look like an empty one.
 *  - **Diff, not document.** Only the rows that changed are written, so two
 *    readers syncing at once cannot erase each other.
 *  - **Guard.** Accounts are never deleted unless the caller says so, and a
 *    bucket that suddenly has fewer records than the stored one is rejected.
 *  - **Retry, keep pending.** A failed write stays queued and retries with
 *    backoff instead of being dropped after one timeout.
 *  - **Say it out loud.** `/api/health` reports the layout, the last error and
 *    any refused deletion, so "the database is not actually durable" is visible
 *    instead of silent.
 */

export interface DurableWriteOptions {
  allowAccountRemoval?: boolean;
  /** Buckets that are legitimately emptied (e.g. an account wipe). */
  allowBucketEmpties?: string[];
}

export interface DurableState {
  configured: boolean;
  layout: DurableLayout | 'disk';
  describe: string;
  reachable: boolean;
  blocked: boolean;
  blockReason: string | null;
  lastReadAt: string | null;
  lastWriteAt: string | null;
  lastError: string | null;
  pendingChanges: number;
  restoredAccounts: number;
  keptBuckets: number;
  accounts: number;
  buckets: number;
  records: number;
}

const RETRY_DELAYS_MS = [250, 900, 2_500];
const QUEUE_DELAY_MS = 450;

let provider: DurableProvider | null | undefined;
let baseline: StorePartitions | null = null;
let pendingStore: ServerDataShape | null = null;
let pendingOptions: DurableWriteOptions = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<{ ok: boolean; error?: string }> | null = null;

const state = {
  reachable: false,
  blocked: false,
  blockReason: null as string | null,
  lastReadAt: null as string | null,
  lastWriteAt: null as string | null,
  lastError: null as string | null,
  restoredAccounts: 0,
  keptBuckets: 0,
  accounts: 0,
  buckets: 0,
  records: 0,
};

function currentProvider(): DurableProvider | null {
  if (provider !== undefined) return provider;
  const postgres = durableProvider();
  provider = postgres ?? createRestProvider();
  return provider;
}

export function isDurableConfigured(): boolean {
  return currentProvider() !== null;
}

export function durableLayout(): DurableLayout | 'disk' {
  const active = currentProvider();
  return active ? active.layout : 'disk';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Read the database, with a few retries. A single failed request is a blip; a
 * host that answers three times with garbage is not a reason to overwrite it.
 */
export async function readDurable(): Promise<{
  configured: boolean;
  ok: boolean;
  partitions?: StorePartitions;
  error?: string;
}> {
  const active = currentProvider();
  if (!active) {
    return { configured: false, ok: false, error: 'No durable database configured.' };
  }

  let lastError: string | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const partitions = await active.read();
      state.reachable = true;
      state.blocked = false;
      state.blockReason = null;
      state.lastReadAt = new Date().toISOString();
      state.lastError = null;
      const summary = partitionSummary(partitions);
      state.accounts = summary.accounts;
      state.buckets = summary.buckets;
      state.records = summary.records;
      return { configured: true, ok: true, partitions };
    } catch (err) {
      lastError = (err as Error).message;
      if (attempt < 2) await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }

  state.reachable = false;
  state.blocked = true;
  state.blockReason = lastError;
  state.lastError = lastError;
  return { configured: true, ok: false, error: lastError ?? 'Database unreachable.' };
}

/** Record what the database currently holds, so writes can be diffed against it. */
export function rememberDurableBaseline(partitions: StorePartitions): void {
  baseline = partitions;
}

/** Merge-safe: the baseline doubles as the previous view for the account guard. */
export function durableBaseline(): StorePartitions | null {
  return baseline;
}

export function queueDurableWrite(store: ServerDataShape, options: DurableWriteOptions = {}): void {
  if (!isDurableConfigured()) return;
  pendingStore = store;
  pendingOptions = {
    allowAccountRemoval: pendingOptions.allowAccountRemoval || options.allowAccountRemoval,
    allowBucketEmpties: [
      ...(pendingOptions.allowBucketEmpties ?? []),
      ...(options.allowBucketEmpties ?? []),
    ],
  };

  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushDurable();
  }, QUEUE_DELAY_MS);
}

/** Write everything queued, now. Returns whether the database has it. */
export async function flushDurable(): Promise<{ ok: boolean; error?: string }> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (inFlight) {
    await inFlight;
  }

  const active = currentProvider();
  if (!active) return { ok: true };
  if (state.blocked) {
    return { ok: false, error: state.blockReason ?? 'Database not reachable.' };
  }

  // Take the queue before awaiting: a write that lands while this flush is in
  // flight must not be dropped by a later `pendingStore = null`.
  const store = pendingStore;
  if (!store) return { ok: true };
  const options = pendingOptions;
  pendingStore = null;
  pendingOptions = {};

  inFlight = (async () => {
    const next = splitStore(store);
    const guarded = guardPartitions(next, baseline, {
      allowAccountRemoval: options.allowAccountRemoval,
      allowBucketEmpties: options.allowBucketEmpties,
    });
    state.restoredAccounts += guarded.restored.length;
    state.keptBuckets += guarded.keptBuckets.length;

    const diff: PartitionDiff = diffPartitions(baseline, guarded.partitions);
    if (diffIsEmpty(diff)) {
      return { ok: true };
    }

    let lastError: string | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await active.apply(diff);
        baseline = guarded.partitions;
        state.lastWriteAt = new Date().toISOString();
        state.lastError = null;
        const summary = partitionSummary(guarded.partitions);
        state.accounts = summary.accounts;
        state.buckets = summary.buckets;
        state.records = summary.records;
        return { ok: true };
      } catch (err) {
        lastError = (err as Error).message;
        state.lastError = lastError;
        if (attempt < 2) await sleep(RETRY_DELAYS_MS[attempt]);
      }
    }

    // The write is *not* dropped: it goes back in the queue, unless a newer
    // write already replaced it (that one contains this one's changes too).
    if (!pendingStore) {
      pendingStore = store;
      pendingOptions = options;
    }
    state.blocked = false;
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        void flushDurable();
      }, 4_000);
    }
    return { ok: false, error: lastError ?? 'Database write failed.' };
  })();

  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

/** Pending row-level changes, for /api/health. */
export function pendingDurableChanges(): number {
  if (!pendingStore) return 0;
  try {
    return diffSize(diffPartitions(baseline, splitStore(pendingStore)));
  } catch {
    return 0;
  }
}

export function durableDiagnostics(): DurableState {
  const active = currentProvider();
  return {
    configured: active !== null,
    layout: active ? active.layout : 'disk',
    describe: active?.describe ?? 'disk-only',
    reachable: active ? state.reachable : false,
    blocked: state.blocked,
    blockReason: state.blockReason,
    lastReadAt: state.lastReadAt,
    lastWriteAt: state.lastWriteAt,
    lastError: state.lastError,
    pendingChanges: pendingDurableChanges(),
    restoredAccounts: state.restoredAccounts,
    keptBuckets: state.keptBuckets,
    accounts: state.accounts,
    buckets: state.buckets,
    records: state.records,
  };
}

/** Tests: start over with a specific database. */
export async function closeDurable(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingStore = null;
  pendingOptions = {};
  baseline = null;
  state.reachable = false;
  state.blocked = false;
  state.blockReason = null;
  state.lastError = null;
  state.lastReadAt = null;
  state.lastWriteAt = null;
  state.restoredAccounts = 0;
  state.keptBuckets = 0;
  if (provider) await provider.close();
  provider = undefined;
}
