import { databaseUrl, diagnoseConnection, PostgresProvider } from '../src/lib/server/db';
import { partitionSummary } from '../src/lib/server/partitions';

/**
 * "Is my database actually connected?"
 *
 * Run this where the server runs (or anywhere with the same environment):
 *
 *   BOOKLIT_DATABASE_URL=postgres://… npm run db:check
 *
 * It creates the tables if they do not exist yet, reads them back, and says in
 * plain words what is wrong when something is. Exit code 1 on failure, so it can
 * be used in a deploy pipeline.
 */

function explain(message: string, connectionString?: string | null): string {
  const known = diagnoseConnection(message, connectionString);
  if (known) return known;
  const text = message.toLowerCase();
  if (/enotfound|getaddrinfo/.test(text)) {
    return 'The host name in BOOKLIT_DATABASE_URL does not resolve. Copy the connection string again from Supabase → Connect.';
  }
  if (/econnrefused|etimedout|timeout/.test(text)) {
    return 'The host was reached but refused the connection. Try the other connection string (direct 5432 vs pooled 6543), and check the database is not paused.';
  }
  if (/password|authentication|28p01/.test(text)) {
    return 'The password is wrong. Reset it in Supabase → Settings → Database → Reset database password, then update BOOKLIT_DATABASE_URL.';
  }
  if (/ssl|self.signed|certificate/.test(text)) {
    return 'TLS problem. Keep the string as pasted; if you run a local Postgres without TLS, set BOOKLIT_DB_SSL=0.';
  }
  if (/permission|denied|42501/.test(text)) {
    return 'The user may not create tables. Use the string of the "postgres" user (the default in Supabase), not a restricted role.';
  }
  return 'Check the value of BOOKLIT_DATABASE_URL on the server: it must start with postgresql:// and contain the password.';
}

async function main() {
  const raw = databaseUrl();
  if (!raw) {
    console.error('✕ BOOKLIT_DATABASE_URL is not set.');
    console.error('  Accounts will live in a container-local file and be lost on restart.');
    console.error('  Supabase → Connect → Connection string (URI), then set it on the host.');
    process.exit(1);
  }

  let host = 'configured host';
  try {
    host = new URL(raw).host;
  } catch {
    // The provider will report a better error than this parse ever could.
  }

  console.log(`Connecting to ${host} …`);
  const provider = PostgresProvider.fromConnectionString(raw);

  try {
    const partitions = await provider.read();
    const summary = partitionSummary(partitions);
    console.log('✓ Connected. Tables exist and were read.');
    console.log(`  accounts: ${summary.accounts}`);
    console.log(`  shelves:  ${summary.buckets} (${summary.records} records)`);
    console.log(`  feed:     ${summary.feed} events`);

    if (summary.accounts === 0) {
      console.log('');
      console.log('  No accounts yet. That is normal on a fresh database:');
      console.log('  open the website and create one, then run this again.');
    } else {
      console.log('');
      console.log('✓ This database already holds real readers. Nothing was written to them.');
    }
    console.log('');
    console.log('  Now confirm the same thing from the server:');
    console.log('  GET https://<your-service>.onrender.com/api/health');
    console.log('  expect: "layout": "postgres", "durable": true, "dataLossRisk": false');
  } catch (err) {
    const message = (err as Error).message;
    console.error(`✕ Could not use this database: ${message}`);
    console.error(`  → ${explain(message, raw)}`);
    process.exit(1);
  } finally {
    await provider.close().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
