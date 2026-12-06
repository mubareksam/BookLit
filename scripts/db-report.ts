#!/usr/bin/env tsx
/**
 * Storage report for the shared Booklit document.
 *
 * The server keeps one JSON document: accounts, tethers, sparks, and a per-user
 * bucket of books, sessions and verification events. That is cheap to run and
 * easy to back up, but it is rewritten in full on every mutation, so the size
 * per reader is the number that decides whether a free tier is enough. This
 * script measures it from real data instead of guessing.
 *
 *   npx tsx scripts/db-report.ts            # report on the local working copy
 *   npx tsx scripts/db-report.ts path.json  # report on a downloaded copy
 */

import fs from 'fs';
import path from 'path';

const CANDIDATES = [
  process.argv[2],
  process.env.BOOKLIT_STORE_FILE,
  '.data/booklit-prod-v2.json',
  'booklit-prod-v2.json',
  '/var/data/booklit-prod-v2.json',
  '/var/data/booklit/booklit-prod-v2.json',
].filter(Boolean) as string[];

const SUPABASE_FREE_BYTES = 500 * 1024 * 1024;

function findStore(): string | null {
  for (const candidate of CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value ?? null), 'utf8');
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

const file = findStore();
if (!file) {
  console.log('No store file found. Looked in:');
  for (const candidate of CANDIDATES) console.log(`  ${candidate}`);
  console.log('\nDeploy with Supabase configured and the document lives in the database;');
  console.log('download it, or point this script at a local development copy.');
  process.exit(0);
}

const raw = fs.readFileSync(file, 'utf8');
const store = JSON.parse(raw) as Record<string, unknown>;
const total = Buffer.byteLength(raw, 'utf8');

const usersData = (store.usersData ?? {}) as Record<string, Record<string, unknown>>;
const accounts = (store.accountsById ?? {}) as Record<string, unknown>;
const follows = (store.followsByUserId ?? {}) as Record<string, string[]>;
const sparks = (store.sparksByEventId ?? {}) as Record<string, string[]>;
const feed = (store.activityFeed ?? []) as unknown[];

const userIds = Object.keys(usersData);
let bookBytes = 0;
let sessionBytes = 0;
let verificationBytes = 0;
let tbrBytes = 0;
let aggregateBytes = 0;
let profileBytes = 0;
let bookCount = 0;
let sessionCount = 0;

const perUser = userIds.map((userId) => {
  const bucket = usersData[userId] ?? {};
  const books = Object.values((bucket.books ?? {}) as Record<string, unknown>);
  const sessions = Object.values((bucket.sessions ?? {}) as Record<string, unknown>);
  const events = Object.values((bucket.verificationEvents ?? {}) as Record<string, unknown>);
  const tbr = Object.values((bucket.tbr ?? {}) as Record<string, unknown>);
  const aggregates = Object.values((bucket.dailyAggregates ?? {}) as Record<string, unknown>);

  const b = bytesOf(books);
  const s = bytesOf(sessions);
  const e = bytesOf(events);
  const t = bytesOf(tbr);
  const a = bytesOf(aggregates);
  const p = bytesOf(bucket.profile);
  bookBytes += b;
  sessionBytes += s;
  verificationBytes += e;
  tbrBytes += t;
  aggregateBytes += a;
  profileBytes += p;
  bookCount += books.length;
  sessionCount += sessions.length;

  return {
    userId,
    username: ((bucket.profile as { username?: string } | undefined)?.username ?? userId).slice(0, 18),
    books: books.length,
    sessions: sessions.length,
    events: events.length,
    bytes: b + s + e + t + a + p,
  };
});

const tracked = perUser.reduce((sum, user) => sum + user.bytes, 0);
const overhead = Math.max(0, total - tracked);
const perReaderAvg = userIds.length > 0 ? tracked / userIds.length : 0;
const projected200 = perReaderAvg * 200 + overhead;

console.log(`\nBooklit store — ${file}`);
console.log(`  total document      ${mb(total)}  (${accounts && Object.keys(accounts).length} accounts, ${userIds.length} buckets)`);
console.log(`  feed                ${feed.length} events · ${kb(bytesOf(feed))}`);
console.log(`  sparks              ${Object.values(sparks).reduce((n, l) => n + l.length, 0)} across ${Object.keys(sparks).length} events · ${kb(bytesOf(sparks))}`);
console.log(`  tethers             ${Object.values(follows).reduce((n, l) => n + l.length, 0)} edges · ${kb(bytesOf(follows))}`);
console.log(`  books               ${bookCount} · ${kb(bookBytes)}`);
console.log(`  sessions            ${sessionCount} · ${kb(sessionBytes)}`);
console.log(`  verification events ${kb(verificationBytes)}`);
console.log(`  TBR items           ${kb(tbrBytes)}`);
console.log(`  daily aggregates    ${kb(aggregateBytes)}`);
console.log(`  profiles            ${kb(profileBytes)}`);
console.log(`  other overhead      ${kb(overhead)}`);

if (perUser.length > 0) {
  const top = [...perUser].sort((a, b) => b.bytes - a.bytes).slice(0, 5);
  console.log('\nHeaviest readers');
  for (const user of top) {
    console.log(
      `  @${user.username.padEnd(18)} ${String(user.books).padStart(3)} books · ${String(user.sessions).padStart(4)} sessions · ${kb(user.bytes)}`
    );
  }
  console.log(
    `\nAverage per reader  ${kb(perReaderAvg)} · ${sessionCount > 0 ? Math.round(sessionBytes / sessionCount / 102.4) / 10 : 0} KB per session`
  );
}

console.log(`\nProjection at 200 readers: ${mb(projected200)}`);
const useOfFree = (projected200 / SUPABASE_FREE_BYTES) * 100;
console.log(`  ${useOfFree.toFixed(2)}% of Supabase's 500 MB free database`);

if (useOfFree > 60) {
  console.log('  → Tight. Trim verification events older than a year, or archive finished years.');
} else if (useOfFree > 20) {
  console.log('  → Comfortable. Keep an eye on it as sessions accumulate.');
} else {
  console.log('  → Plenty of headroom.');
}

console.log('\nWhat actually costs: every session stores its verification trail.');
console.log('Sessions are the product, so they stay; the ledger is what to watch.\n');
