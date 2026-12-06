import { NextRequest, NextResponse } from 'next/server';
import { nativeRecover } from '@/lib/server/nativeAuth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/token/recover { email, code, password }
 * Native password reset with a saved recovery code. Returns a fresh session
 * token plus a replacement code, because the presented code is consumed.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      email?: string;
      code?: string;
      password?: string;
    };
    const result = await nativeRecover(body);
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    return NextResponse.json(
      { error: `Recovery failed: ${(err as Error).message}` },
      { status: 500 }
    );
  }
}
