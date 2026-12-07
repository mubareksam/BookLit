import { NextResponse } from 'next/server';

/**
 * The keep-alive ping.
 *
 * A free instance sleeps after ~15 minutes of quiet, and the next reader pays
 * 20–40 seconds for it. An uptime monitor pointed here every 5–10 minutes keeps
 * the desk warm — and, unlike /api/health, this route touches nothing: no store
 * hydration, no database write, no cost beyond the request itself.
 *
 *   https://<your-service>.onrender.com/api/ping
 *
 * Point UptimeRobot, Better Stack or cron-job.org at it. If the instance is
 * asleep the ping still wakes it, which is the point.
 */
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store, max-age=0' };

export async function GET() {
  return NextResponse.json(
    { ok: true, service: 'booklit', at: new Date().toISOString() },
    { headers: noStore }
  );
}

export async function HEAD() {
  return new NextResponse(null, { status: 204, headers: noStore });
}
