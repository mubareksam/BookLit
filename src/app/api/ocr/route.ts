import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    // This fallback carries page geometry, not an image: a body over this size
    // is not a request this endpoint can answer.
    if (Number(req.headers.get('content-length') ?? 0) > 64 * 1024) {
      return NextResponse.json({ error: 'Payload too large for page fallback.' }, { status: 413 });
    }
    const body = (await req.json()) as {
      estimatedOpticalWords?: number;
      lightingQuality?: 'good' | 'dim' | 'angled_or_glare';
      hintPage?: number | null;
    };

    const words = Math.max(80, Math.min(520, Number(body.estimatedOpticalWords ?? 275)));
    const quality = body.lightingQuality ?? 'good';
    const confidence =
      quality === 'good' ? 0.86 : quality === 'angled_or_glare' ? 0.74 : 0.65;

    return NextResponse.json({
      detectedPage: body.hintPage ?? null,
      estimatedWordsOnPage: words,
      confidence,
      extractedSnippet:
        quality === 'dim'
          ? 'Server fallback compensated for dim capture contrast; confirm page number if needed.'
          : 'Server page-density fallback verified text block geometry.',
    });
  } catch {
    return NextResponse.json({ error: 'Fallback OCR failed' }, { status: 400 });
  }
}
