import fs from 'fs';
import path from 'path';
import { databaseUrl, durableProvider } from './db';
import { hasRestConfig } from './restStore';

/**
 * Booklit durable storage.
 *
 * Accounts, follows/tethers, sparks, duels, challenges and cloud snapshots all
 * live in one server-side document. Deploys (new builds) must never wipe it, so
 * this module resolves the most durable place to persist that document:
 *
 *   1. Supabase / Postgres REST (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`)
 *      — survives redeploys, restarts and instance replacement.
 *   2. A persistent disk mount (`BOOKLIT_DATA_DIR`, `/var/data`, …).
 *   3. Local `.data/` folder (development).
 *
 * The JSON file is always kept as a fast local working copy with a `.backup`
 * revision, and remote writes are coalesced so bursts of updates stay cheap.
 */

export const STORE_FILE_NAME = 'booklit-prod-v2.json';
export const STORE_BACKUP_NAME = 'booklit-prod-v2.backup.json';

export interface StorageLocation {
  dir: string;
  dataFile: string;
  backupFile: string;
  writable: boolean;
  source: string;
}

let cachedLocation: StorageLocation | null = null;
let lastWriteError: string | null = null;

/**
 * A durable database is configured when there is a Postgres connection string
 * (preferred: real transactions, real rows) or a Supabase REST URL + service
 * key. Disk alone is a working copy, never a home: free hosts recycle their
 * containers and the folder goes with them.
 */
export function isRemoteConfigured(): boolean {
  return Boolean(databaseUrl()) || hasRestConfig() || durableProvider() !== null;
}

function canWriteToDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.booklit-write-probe');
    fs.writeFileSync(probe, String(Date.now()), 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function resolveStorageLocation(): StorageLocation {
  if (cachedLocation) return cachedLocation;

  const candidates: Array<{ dir: string; source: string }> = [];
  if (process.env.BOOKLIT_DATA_DIR) {
    candidates.push({ dir: process.env.BOOKLIT_DATA_DIR, source: 'env:BOOKLIT_DATA_DIR' });
  }
  if (process.env.BOOKLIT_PERSISTENT_DIR) {
    candidates.push({ dir: process.env.BOOKLIT_PERSISTENT_DIR, source: 'env:BOOKLIT_PERSISTENT_DIR' });
  }
  if (fs.existsSync('/var/data')) {
    candidates.push({ dir: path.join('/var/data', 'booklit'), source: 'render-disk:/var/data' });
  }
  candidates.push({ dir: path.join(process.cwd(), '.data'), source: 'local:.data' });

  for (const candidate of candidates) {
    if (canWriteToDir(candidate.dir)) {
      cachedLocation = {
        dir: candidate.dir,
        dataFile: path.join(candidate.dir, STORE_FILE_NAME),
        backupFile: path.join(candidate.dir, STORE_BACKUP_NAME),
        writable: true,
        source: candidate.source,
      };
      return cachedLocation;
    }
  }

  // Nothing is writable: keep the process alive in memory and report clearly.
  const fallbackDir = candidates[candidates.length - 1].dir;
  cachedLocation = {
    dir: fallbackDir,
    dataFile: path.join(fallbackDir, STORE_FILE_NAME),
    backupFile: path.join(fallbackDir, STORE_BACKUP_NAME),
    writable: false,
    source: 'volatile:read-only-filesystem',
  };
  return cachedLocation;
}

export function readLocalJson(): unknown | null {
  const location = resolveStorageLocation();
  for (const file of [location.dataFile, location.backupFile]) {
    try {
      if (!fs.existsSync(file)) continue;
      const raw = fs.readFileSync(file, 'utf8');
      if (!raw.trim()) continue;
      return JSON.parse(raw) as unknown;
    } catch (err) {
      lastWriteError = `Could not read ${path.basename(file)}: ${(err as Error).message}`;
    }
  }
  return null;
}

export function writeLocalJson(data: unknown): boolean {
  const location = resolveStorageLocation();
  if (!location.writable) {
    lastWriteError = 'Data directory is not writable on this host.';
    return false;
  }
  try {
    fs.mkdirSync(location.dir, { recursive: true });
    // Keep one clean revision so a crash mid-write can never lose everything.
    try {
      if (fs.existsSync(location.dataFile)) {
        fs.copyFileSync(location.dataFile, location.backupFile);
      }
    } catch {
      // Backup is best-effort; the fresh write still proceeds.
    }
    const tmp = `${location.dataFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, location.dataFile);
    lastWriteError = null;
    return true;
  } catch (err) {
    lastWriteError = `Write failed: ${(err as Error).message}`;
    return false;
  }
}

export interface StorageDiagnostics {
  backend: 'postgres' | 'supabase' | 'legacy-document' | 'persistent-disk' | 'local-disk' | 'volatile';
  durable: boolean;
  writable: boolean;
  source: string;
  dataDir: string;
  remoteConfigured: boolean;
  lastWriteError: string | null;
}

export function storageDiagnostics(extra?: Record<string, unknown>): StorageDiagnostics & Record<string, unknown> {
  const location = resolveStorageLocation();
  const remoteConfigured = isRemoteConfigured();
  const diskBacked = location.writable && location.source !== 'local:.data';
  const backend: StorageDiagnostics['backend'] = databaseUrl()
    ? 'postgres'
    : hasRestConfig()
    ? 'supabase'
    : diskBacked
    ? 'persistent-disk'
    : location.writable
    ? 'local-disk'
    : 'volatile';

  return {
    backend,
    durable: remoteConfigured || diskBacked,
    writable: location.writable,
    source: location.source,
    dataDir: location.dir,
    remoteConfigured,
    lastWriteError,
    ...(extra ?? {}),
  };
}
