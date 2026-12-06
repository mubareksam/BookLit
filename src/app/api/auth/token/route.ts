import { NextRequest, NextResponse } from 'next/server';
import { nativeSignIn } from '@/lib/server/nativeAuth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/token { identifier, password }
 * Native sign-in: the same account rules as the web, returning the HMAC session
 * token instead of setting a cookie. The client stores it in the OS keystore and
 * sends `Authorization: Bearer <token>` on every later call.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      identifier?: string;
      password?: string;
    };
    const result = await nativeSignIn(body);
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    return NextResponse.json(
      { error: `Sign-in failed: ${(err as Error).message}` },
      { status: 500 }
    );
  }
}
