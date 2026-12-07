import {
  ActivityFeedEvent,
  LiveWatchSession,
  ReadingChallenge,
  ReadingDuel,
  ScanReviewItem,
  ScanTranscript,
  UserProfile,
} from '../types';
import fs from 'fs';
import {
  isRemoteConfigured,
  readLocalJson,
  resolveStorageLocation,
  storageDiagnostics,
  writeLocalJson,
} from './storage';
import {
  durableBaseline,
  durableDiagnostics,
  flushDurable,
  queueDurableWrite,
  readDurable,
  rememberDurableBaseline,
  type DurableWriteOptions,
} from './durable';
import { joinStore, mergeStores, splitStore } from './partitions';

export interface StoredAccountRecord {
  user: UserProfile;
  /** Empty for Google-only accounts that never chose a password. */
  passwordSalt: string;
  passwordHash: string;
  /** Google "sub" claim — stable per Google account, used to match sign-ins. */
  googleSubject?: string | null;
  /**
   * Offline recovery: a one-time code the reader saves. Email links need a mail
   * provider; a recovery code always works, even on a server with no mail.
   */
  recoverySalt?: string | null;
  recoveryHash?: string | null;
  recoveryIssuedAt?: string | null;
  emailVerifiedAt?: string | null;
}

export interface PasswordResetRecord {
  accountId: string;
  email: string;
  requestedAt: string;
  expiresAt: string;
  usedAt?: string | null;
}

export interface UserCloudBucket {
  profile: UserProfile;
  books: Record<string, unknown>;
  sessions: Record<string, unknown>;
  verificationEvents: Record<string, unknown>;
  tbr: Record<string, unknown>;
  dailyAggregates: Record<string, unknown>;
  /** Sticky notes and page notes, keyed by id. Optional: older buckets lack it. */
  notes?: Record<string, unknown>;
  /**
   * bookId → page → the text recovered from that page when the reader scanned
   * it. Used for the possession challenge ("scan an earlier page"), never for
   * photographs: only the words leave the camera, and only words are kept.
   */
  scanIndex?: Record<string, Record<string, ScanTranscript>>;
  updatedAt: string;
}

export interface ServerDataShape {
  accountsById: Record<string, StoredAccountRecord>;
  accountIdByEmail: Record<string, string>;
  accountIdByUsername: Record<string, string>;
  /** Google subject → account id (Google sign-in lookup). */
  accountIdByGoogleSub: Record<string, string>;
  /** sha256(reset token) → pending reset. Tokens themselves are never stored. */
  passwordResets: Record<string, PasswordResetRecord>;
  usersData: Record<string, UserCloudBucket>;
  liveWatchRooms: Record<string, LiveWatchSession>;
  challenges: Record<string, ReadingChallenge>;
  duels: Record<string, ReadingDuel>;
  followsByUserId: Record<string, string[]>;
  /** Sparks (Booklit's verified "like") keyed by activity event id → user ids. */
  sparksByEventId: Record<string, string[]>;
  activityFeed: ActivityFeedEvent[];
  /** Partial scans awaiting a human look. */
  scanReviews: Record<string, ScanReviewItem>;
  /** ISO timestamp of the last durable write (used to pick the freshest copy). */
  updatedAt?: string;
  schemaVersion?: number;
}

export const STORE_SCHEMA_VERSION = 6;

function createEmptyStore(): ServerDataShape {
  return {
    accountsById: {},
    accountIdByEmail: {},
    accountIdByUsername: {},
    accountIdByGoogleSub: {},
    passwordResets: {},
    usersData: {},
    liveWatchRooms: {},
    challenges: {},
    duels: {},
    followsByUserId: {},
    sparksByEventId: {},
    activityFeed: [],
    scanReviews: {},
    schemaVersion: STORE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeStore(parsed: Partial<ServerDataShape> | null | undefined): ServerDataShape {
  const empty = createEmptyStore();
  if (!parsed || typeof parsed !== 'object') return empty;
  return {
    accountsById: parsed.accountsById ?? {},
    accountIdByEmail: parsed.accountIdByEmail ?? {},
    accountIdByUsername: parsed.accountIdByUsername ?? {},
    accountIdByGoogleSub: parsed.accountIdByGoogleSub ?? {},
    passwordResets: parsed.passwordResets ?? {},
    usersData: parsed.usersData ?? {},
    liveWatchRooms: parsed.liveWatchRooms ?? {},
    challenges: parsed.challenges ?? {},
    duels: parsed.duels ?? {},
    followsByUserId: parsed.followsByUserId ?? {},
    sparksByEventId: parsed.sparksByEventId ?? {},
    activityFeed: Array.isArray(parsed.activityFeed) ? parsed.activityFeed : [],
    scanReviews: parsed.scanReviews ?? {},
    schemaVersion: STORE_SCHEMA_VERSION,
    updatedAt: parsed.updatedAt ?? new Date().toISOString(),
  };
}

// ---- In-process cache -------------------------------------------------------
// Next.js compiles every API route into its own bundle, so each route can hold
// its own copy of this module while sharing the same data file. The cache is
// therefore validated against the file's mtime on every read; a newer file on
// disk always wins, which keeps concurrent routes from clobbering each other.
let cache: ServerDataShape | null = null;
let cacheFileMtimeMs = 0;
// `durableHydrated` = the document has been reconciled with the durable source
// (remote database / disk). A plain in-memory read must never satisfy it.
let durableHydrated = false;
// `durableReadOk` = this process has seen the database at least once. Writes are
// refused while it is false, because the only thing worse than a stale copy is
// a blind copy overwriting the real one.
let durableReadOk = false;
let durableBlockedReason: string | null = null;
let hydrationPromise: Promise<void> | null = null;
let lastSavedAt: string | null = null;
let lastSaveError: string | null = null;

function dataFileMtimeMs(): number {
  try {
    return fs.statSync(resolveStorageLocation().dataFile).mtimeMs;
  } catch {
    return 0;
  }
}

function updatedAtMs(store: ServerDataShape | null): number {
  if (!store?.updatedAt) return 0;
  const ms = new Date(store.updatedAt).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function accountCount(store: ServerDataShape | null): number {
  return store ? Object.keys(store.accountsById ?? {}).length : 0;
}

/**
 * Load the durable document once per process. API routes await this before
 * touching the store so a fresh instance (right after a deploy) restores every
 * account, tether, spark, duel and cloud snapshot instead of starting empty.
 */
export async function ensureStoreHydrated(): Promise<void> {
  if (durableHydrated) return;
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      const local = normalizeStore(readLocalJson() as Partial<ServerDataShape> | null);
      let chosen = local;

      if (isRemoteConfigured()) {
        const durable = await readDurable();
        if (durable.ok && durable.partitions) {
          // The database is the truth; the local file is a cache that may be
          // older, newer, or from a container that has since been recycled.
          // Merge both so neither side can subtract a reader.
          const durableStore = normalizeStore(joinStore(durable.partitions, local));
          rememberDurableBaseline(durable.partitions);
          chosen = mergeStores(local, durableStore);
          durableReadOk = true;
          // Anything the merge recovered that the database lacks is pushed now.
          queueDurableWrite(chosen);
        } else {
          // Could not read the database. Serve what we have — and refuse to
          // write over a database we cannot see. This one rule is what stops a
          // cold start from deleting every account.
          durableReadOk = false;
          durableBlockedReason = durable.error ?? 'Database unreachable.';
          lastSaveError = `Database unreachable: ${durableBlockedReason}`;
        }
      }

      // One hygiene pass per boot. Skipped when the view is empty or blind:
      // trimming tethers and sparks against a partial view is how a healthy
      // store gets quietly emptied.
      if (accountCount(chosen) > 0 && (durableReadOk || !isRemoteConfigured())) {
        const compacted = compactServerStore(chosen);
        if (compacted.changed) {
          chosen.updatedAt = new Date().toISOString();
          queueDurableWrite(chosen);
        }
      }

      cache = chosen;
      durableHydrated = true;

      // Say it once, at boot, where the platform's logs will keep it.
      if (isRemoteConfigured() && !durableReadOk) {
        console.error(
          `[booklit] database unreachable (${durableBlockedReason ?? 'unknown error'}). ` +
            'Serving the last known copy and refusing to write over a database this process cannot see.'
        );
      } else if (!isRemoteConfigured() && process.env.NODE_ENV === 'production') {
        console.warn(
          '[booklit] no database configured: accounts and shelves live in a container-local file ' +
            'and will be lost when this service restarts. Set BOOKLIT_DATABASE_URL (Postgres connection ' +
            'string) or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. GET /api/health reports the risk.'
        );
      } else if (durableReadOk) {
        const summary = (() => {
          try {
            const parts = splitStore(chosen);
            return `${Object.keys(parts.accounts).length} accounts, ${Object.keys(parts.buckets).length} shelves`;
          } catch {
            return 'unknown';
          }
        })();
        console.log(`[booklit] database ready (${summary}).`);
      }

      // Seed the local working copy from the durable copy when needed.
      if (accountCount(chosen) > 0 && writeLocalJson(chosen)) {
        cacheFileMtimeMs = dataFileMtimeMs();
      }
    })().finally(() => {
      hydrationPromise = null;
    });
  }
  await hydrationPromise;
}

/**
 * Tests only: forget the hydrated document so a "cold start" can be simulated
 * without spawning a second process. Never called from application code.
 */
export function resetStoreForTests(): void {
  cache = null;
  cacheFileMtimeMs = 0;
  durableHydrated = false;
  hydrationPromise = null;
  durableReadOk = false;
  durableBlockedReason = null;
  lastSavedAt = null;
  lastSaveError = null;
}

export function readServerStore(): ServerDataShape {
  const location = resolveStorageLocation();

  // Read-only host: memory is the only place we can hold the document.
  if (cache && !location.writable) return cache;

  const mtime = dataFileMtimeMs();
  if (cache && mtime > 0 && mtime === cacheFileMtimeMs) return cache;

  // Another route (or instance) wrote a newer document, or this process has not
  // loaded anything yet — read the freshest copy from disk.
  const fromDisk = normalizeStore(readLocalJson() as Partial<ServerDataShape> | null);

  // A missing file is ambiguous (first boot, or a remote-backed instance whose
  // local write failed). Never trade known accounts for an unknown disk state.
  if (mtime === 0 && cache && accountCount(cache) > 0) return cache;

  cache = fromDisk;
  cacheFileMtimeMs = mtime;
  return cache;
}

export function writeServerStore(data: ServerDataShape, options: DurableWriteOptions = {}): boolean {
  data.schemaVersion = STORE_SCHEMA_VERSION;
  data.updatedAt = new Date().toISOString();
  cache = data;

  const localOk = writeLocalJson(data);
  queueDurableWrite(data, options);

  if (localOk) {
    cacheFileMtimeMs = dataFileMtimeMs();
    lastSavedAt = data.updatedAt;
    lastSaveError = null;
  } else if (!isRemoteConfigured()) {
    lastSaveError = 'Local data directory is not writable.';
  }

  // With a database configured, "accepted" means the database has a copy: a
  // local file on a container that may be recycled in fifteen minutes is not
  // a place to tell a reader their account is safe.
  if (isRemoteConfigured()) return !durableBlockedReason;
  return localOk;
}

/**
 * Await the durable write — used on signup, sign-in recovery and account
 * deletion, where silently failing would be a lie.
 */
export async function persistStoreNow(
  data: ServerDataShape,
  options: DurableWriteOptions = {}
): Promise<boolean> {
  const accepted = writeServerStore(data, options);
  if (!isRemoteConfigured()) return accepted;
  const flushed = await flushDurable();
  if (!flushed.ok) lastSaveError = flushed.error ?? 'Database write failed.';
  return accepted && flushed.ok;
}

export function getStoreDiagnostics(): Record<string, unknown> {
  const store = readServerStore();
  const durable = durableDiagnostics();
  return storageDiagnostics({
    // Named `durableDetail` so the flat `durable` boolean stays a boolean.
    durableDetail: durable,
    durableReadOk,
    durableBlockedReason,
    accounts: Object.keys(store.accountsById ?? {}).length,
    tethers: Object.values(store.followsByUserId ?? {}).reduce(
      (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
      0
    ),
    sparks: Object.values(store.sparksByEventId ?? {}).reduce(
      (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
      0
    ),
    duels: Object.keys(store.duels ?? {}).length,
    challenges: Object.keys(store.challenges ?? {}).length,
    activityEvents: (store.activityFeed ?? []).length,
    lastUpdatedAt: store.updatedAt ?? null,
    lastSavedAt:
      lastSavedAt ??
      (dataFileMtimeMs() > 0 ? new Date(dataFileMtimeMs()).toISOString() : null),
    lastSaveError,
    durableHydrated,
    dataFile: resolveStorageLocation().dataFile,
  });
}

/**
 * Storage hygiene for a single-document store.
 *
 * The document is rewritten in full on every mutation, so anything that grows
 * without a bound eventually costs every reader. Sparks are the one structure
 * that outlived its event: an event rotates out of the 120-item feed while its
 * spark list stays behind forever. This trims what can no longer be seen,
 * drops tethers to accounts that no longer exist, and reports what changed so
 * the caller can persist once instead of on every request.
 */
export function compactServerStore(store: ServerDataShape): { changed: boolean; droppedSparks: number; droppedTethers: number } {
  const before = JSON.stringify(store).length;

  const liveEvents = new Set((store.activityFeed ?? []).map((event) => event.id));
  let droppedSparks = 0;
  for (const eventId of Object.keys(store.sparksByEventId ?? {})) {
    if (!liveEvents.has(eventId)) {
      droppedSparks += (store.sparksByEventId[eventId] ?? []).length;
      delete store.sparksByEventId[eventId];
      continue;
    }
    const list = store.sparksByEventId[eventId];
    if (list.length > 300) {
      droppedSparks += list.length - 300;
      store.sparksByEventId[eventId] = list.slice(0, 300);
    }
  }

  const knownAccounts = new Set(Object.keys(store.accountsById ?? {}));
  let droppedTethers = 0;
  for (const [userId, list] of Object.entries(store.followsByUserId ?? {})) {
    if (!knownAccounts.has(userId)) {
      droppedTethers += list.length;
      delete store.followsByUserId[userId];
      continue;
    }
    const cleaned = Array.from(new Set(list.filter((id) => knownAccounts.has(id))));
    if (cleaned.length !== list.length) {
      droppedTethers += list.length - cleaned.length;
      store.followsByUserId[userId] = cleaned;
    }
  }

  const cutoff = Date.now() - 45 * 86_400_000;
  const keptFeed = (store.activityFeed ?? []).filter(
    (event) => new Date(event.createdAt).getTime() >= cutoff
  );
  if (keptFeed.length !== (store.activityFeed ?? []).length) {
    store.activityFeed = keptFeed;
  }

  const changed = JSON.stringify(store).length !== before;
  return { changed, droppedSparks, droppedTethers };
}

export function appendActivityEvent(
  store: ServerDataShape,
  params: Omit<ActivityFeedEvent, 'id' | 'createdAt'>
): void {
  const entry: ActivityFeedEvent = {
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...params,
  };
  store.activityFeed = [entry, ...store.activityFeed].slice(0, 120);
}

const voiceRateBuckets = new Map<string, number[]>();

export function checkVoiceRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxRequests = 12;

  const history = (voiceRateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxRequests) {
    const oldest = history[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    voiceRateBuckets.set(key, history);
    return { allowed: false, retryAfterSeconds };
  }

  history.push(now);
  voiceRateBuckets.set(key, history);
  return { allowed: true, retryAfterSeconds: 0 };
}

// ---- Auth attempt throttling (brute-force protection) -----------------------
const authAttemptBuckets = new Map<string, number[]>();

export function checkAuthAttemptLimit(identifier: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 10;
  const key = identifier.trim().toLowerCase();

  const history = (authAttemptBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - history[0]) / 1000));
    authAttemptBuckets.set(key, history);
    return { allowed: false, retryAfterSeconds };
  }
  history.push(now);
  authAttemptBuckets.set(key, history);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearAuthAttemptLimit(identifier: string): void {
  authAttemptBuckets.delete(identifier.trim().toLowerCase());
}

// ---- Password reset throttling ---------------------------------------------
const passwordResetBuckets = new Map<string, number[]>();

/** At most 5 reset emails per address per 15 minutes. */
export function checkPasswordResetRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxRequests = 5;
  const bucketKey = key.trim().toLowerCase();

  const history = (passwordResetBuckets.get(bucketKey) ?? []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - history[0]) / 1000));
    passwordResetBuckets.set(bucketKey, history);
    return { allowed: false, retryAfterSeconds };
  }
  history.push(now);
  passwordResetBuckets.set(bucketKey, history);
  return { allowed: true, retryAfterSeconds: 0 };
}
