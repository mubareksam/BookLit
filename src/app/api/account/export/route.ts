import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore } from '@/lib/server/store';
import { archiveFileName, buildArchive, buildArchiveCsv } from '@/lib/domain/archive';

export const dynamic = 'force-dynamic';

/**
 * GET /api/account/export?format=json|csv
 *
 * Everything the database holds about the signed-in reader. The website builds
 * its export from the local store; the native apps, which have no IndexedDB,
 * ask here with the same session they use for everything else — one record, one
 * shape, whichever screen is asking.
 */
export async function GET(req: NextRequest) {
  await ensureStoreHydrated();
  const authUser = getAuthenticatedUser(req);
  if (!authUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const format = (req.nextUrl.searchParams.get('format') ?? 'json').toLowerCase();
  if (format !== 'json' && format !== 'csv') {
    return NextResponse.json(
      { error: 'Export format must be json or csv.' },
      { status: 400 }
    );
  }

  const store = readServerStore();
  const bucket = store.usersData[authUser.id] ?? {};
  const exportedAt = new Date().toISOString();
  const filename = archiveFileName(format, exportedAt);

  const body =
    format === 'csv'
      ? buildArchiveCsv(bucket)
      : JSON.stringify(
          buildArchive(
            {
              id: authUser.id,
              username: authUser.username ?? '',
              displayName: authUser.display_name ?? authUser.username ?? '',
              email: authUser.email ?? '',
            },
            bucket,
            exportedAt
          ),
          null,
          2
        );

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
