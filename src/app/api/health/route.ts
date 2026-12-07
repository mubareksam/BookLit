import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { databaseUrl, diagnoseConnection } from '@/lib/server/db';
import { flushDurable } from '@/lib/server/durable';
import { ensureStoreHydrated, getStoreDiagnostics } from '@/lib/server/store';

/**
 * Storage health, stated plainly.
 *
 * `durable: false` on a host that recycles containers means every account will
 * eventually disappear — which is exactly what happened on the free tier. The
 * endpoint now says so, names the database layout in use, and separates "the
 * database is unreachable" from "there is no database", because the fix is
 * different for each.
 */
/**
 * HEAD is answered from the process itself: an uptime monitor asking "are you
 * there?" must not trigger a read, a flush, or a database round-trip.
 */
export async function HEAD() {
  return new NextResponse(null, {
    status: 200,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

export async function GET(req: NextRequest) {
  await ensureStoreHydrated();
  // Settle queued rows first, so `pendingChanges` and `lastDurableWriteAt`
  // describe the database rather than the moment this request arrived. Bounded:
  // a slow database must not make the health check itself hang.
  await Promise.race([
    flushDurable(),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]);
  const diagnostics = getStoreDiagnostics();
  const viewer = getAuthenticatedUser(req);
  const durable = diagnostics.durableDetail as Record<string, unknown> | undefined;

  const layout = (durable?.layout as string | undefined) ?? 'disk';
  const blocked = Boolean(durable?.blocked);
  const blockedReason = (durable?.blockReason as string | undefined) ?? null;
  // The raw socket error names a cause an operator cannot act on; this names the fix.
  const hint = blocked ? diagnoseConnection(blockedReason ?? diagnostics.lastSaveError as string, databaseUrl()) : null;
  const accountCount = Number(diagnostics.accounts ?? 0);

  const publicInfo = {
    status: blocked ? 'degraded' : 'ok',
    storage: {
      backend: diagnostics.backend,
      layout,
      database: durable?.describe ?? null,
      durable: diagnostics.durable,
      /** True when a recycled container would take accounts with it. */
      dataLossRisk: !diagnostics.durable,
      writesBlocked: blocked,
      blockedReason,
      hint,
      remoteConfigured: diagnostics.remoteConfigured,
      writable: diagnostics.writable,
      dataDir: diagnostics.dataDir,
      lastSavedAt: diagnostics.lastSavedAt,
      lastSaveError: diagnostics.lastSaveError,
      lastDurableWriteAt: durable?.lastWriteAt ?? null,
      pendingChanges: durable?.pendingChanges ?? 0,
      /** Accounts the guard refused to delete. Non-zero means it saved a reader. */
      restoredAccounts: durable?.restoredAccounts ?? 0,
      note: diagnostics.durable
        ? null
        : 'No database is configured. Accounts live in a container-local file and will be lost when this service restarts. Set BOOKLIT_DATABASE_URL (or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).',
    },
    accounts: accountCount,
  };

  if (!viewer) {
    return NextResponse.json(publicInfo);
  }

  return NextResponse.json({ ...publicInfo, counts: diagnostics });
}
