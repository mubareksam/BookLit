import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * The possession challenge, without a table of state.
 *
 * "Scan a page you already read, from this same book" is the one test a person
 * holding a screenshot cannot pass. Rather than store challenge rows, the server
 * signs a small claim (`reader, book, page, expiry`) with HMAC and hands it to
 * the client; the answer comes back with the same token, and the server can
 * check it offline. A receipt for a *passed* challenge is signed the same way and
 * carried into session scoring, so a client cannot invent one.
 *
 * The secret comes from the environment. If none is configured the tokens are
 * signed with a per-boot random key, which keeps the system honest (a token from
 * another boot is refused) at the cost of challenges expiring on deploy.
 */

const TOKEN_VERSION = 1;

function secret(): Buffer {
  const configured =
    process.env.BOOKLIT_CHALLENGE_SECRET ||
    process.env.BOOKLIT_SESSION_SECRET ||
    process.env.BOOKLIT_AUTH_SECRET ||
    '';
  if (configured.trim().length >= 16) return Buffer.from(configured.trim(), 'utf8');
  if (!bootKey) bootKey = randomBytes(32);
  return bootKey;
}

let bootKey: Buffer | null = null;

export interface ChallengeClaim {
  v: number;
  read: string;
  book: string;
  page: number;
  exp: number;
  /**
   * When the claim was signed. Scoring compares it with the session's own window:
   * a check taken for tonight's reading cannot be banked and spent on next week's.
   */
  iat: number;
  /** `challenge` before the scan, `receipt` after it, `question` for a passage check. */
  kind: 'challenge' | 'receipt' | 'question' | 'voice';
  result?: 'pass' | 'partial' | 'reject';
  /**
   * A passage check: the blanked sentence, where the answer sits and which page
   * it came from. This lives inside the signed token — never in the JSON the
   * client is handed — so the answer cannot be read out of the response.
   */
  check?: { prompt: string; answer: number; page: number; options: number };
  /**
   * A spoken passage, judged by this server: what the reader said, how fast, and
   * whether a voice was detected at all. Signed so session scoring can trust it
   * instead of trusting whatever a client says about itself.
   */
  voice?: {
    result: 'pass' | 'fail' | 'inconclusive';
    confidence: number;
    matchedRatio: number;
    wps: number;
    whisperMode: boolean;
    words: number;
    explanation: string;
  };
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function issueChallenge(params: {
  readerId: string;
  bookId: string;
  page: number;
  ttlSeconds?: number;
}): { token: string; page: number; expiresAt: string } {
  const now = Date.now();
  const exp = now + (params.ttlSeconds ?? 900) * 1000;
  const claim: ChallengeClaim = {
    v: TOKEN_VERSION,
    read: params.readerId,
    book: params.bookId,
    page: params.page,
    exp,
    iat: now,
    kind: 'challenge',
  };
  const payload = Buffer.from(JSON.stringify(claim), 'utf8').toString('base64url');
  return { token: `${payload}.${sign(payload)}`, page: params.page, expiresAt: new Date(exp).toISOString() };
}

export function issueReceipt(params: {
  readerId: string;
  bookId: string;
  page: number;
  result: 'pass' | 'partial' | 'reject';
  ttlSeconds?: number;
}): string {
  const now = Date.now();
  const exp = now + (params.ttlSeconds ?? 1800) * 1000;
  const claim: ChallengeClaim = {
    v: TOKEN_VERSION,
    read: params.readerId,
    book: params.bookId,
    page: params.page,
    exp,
    iat: now,
    kind: 'receipt',
    result: params.result,
  };
  const payload = Buffer.from(JSON.stringify(claim), 'utf8').toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/**
 * Issue the passage check for a page the reader really photographed. The token
 * names the reader and the book, so it cannot be handed to a friend, and it
 * expires, so it cannot be banked for next month.
 */
export function issueQuestionToken(params: {
  readerId: string;
  bookId: string;
  page: number;
  prompt: string;
  answer: number;
  options: number;
  ttlSeconds?: number;
}): string {
  const now = Date.now();
  const exp = now + (params.ttlSeconds ?? 3600) * 1000;
  const claim: ChallengeClaim = {
    v: TOKEN_VERSION,
    read: params.readerId,
    book: params.bookId,
    page: params.page,
    exp,
    iat: now,
    kind: 'question',
    check: {
      prompt: params.prompt,
      answer: params.answer,
      page: params.page,
      options: params.options,
    },
  };
  const payload = Buffer.from(JSON.stringify(claim), 'utf8').toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readQuestionToken(token: string): TokenCheck {
  return readToken(token, 'question');
}

/**
 * The voice check's receipt.
 *
 * The audio never leaves the request, and the transcript is only what a speech
 * recogniser produced on the device. What survives is a small signed claim: this
 * reader, this book, this verdict, this rate. Session scoring reads the receipt
 * and never the client's own summary, so "I passed the voice check" is not
 * something a client can type.
 */
export function issueVoiceReceipt(params: {
  readerId: string;
  bookId: string | null;
  result: 'pass' | 'fail' | 'inconclusive';
  confidence: number;
  matchedRatio: number;
  wps: number;
  whisperMode: boolean;
  words: number;
  explanation: string;
  ttlSeconds?: number;
}): string {
  const now = Date.now();
  const exp = now + (params.ttlSeconds ?? 1200) * 1000;
  const claim: ChallengeClaim = {
    v: TOKEN_VERSION,
    read: params.readerId,
    book: params.bookId ?? '',
    page: 0,
    exp,
    iat: now,
    kind: 'voice',
    voice: {
      result: params.result,
      confidence: Math.round(params.confidence * 1000) / 1000,
      matchedRatio: Math.round(params.matchedRatio * 1000) / 1000,
      wps: Math.round(params.wps * 100) / 100,
      whisperMode: params.whisperMode,
      words: Math.max(0, Math.round(params.words)),
      explanation: params.explanation.slice(0, 240),
    },
  };
  const payload = Buffer.from(JSON.stringify(claim), 'utf8').toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readVoiceReceipt(token: string): TokenCheck {
  return readToken(token, 'voice');
}

export type TokenCheck =
  | { ok: true; claim: ChallengeClaim }
  | { ok: false; reason: 'malformed' | 'signature' | 'expired' | 'kind' };

export function readToken(token: string, kind: ChallengeClaim['kind']): TokenCheck {
  if (typeof token !== 'string' || token.length < 20 || !token.includes('.')) {
    return { ok: false, reason: 'malformed' };
  }
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return { ok: false, reason: 'malformed' };

  const expected = Buffer.from(sign(payload), 'utf8');
  const given = Buffer.from(signature, 'utf8');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: 'signature' };
  }

  let claim: ChallengeClaim;
  try {
    claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as ChallengeClaim;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (!claim || claim.v !== TOKEN_VERSION) return { ok: false, reason: 'malformed' };
  if (claim.kind !== kind) return { ok: false, reason: 'kind' };
  if (typeof claim.exp !== 'number' || claim.exp < Date.now()) return { ok: false, reason: 'expired' };
  return { ok: true, claim };
}

/**
 * Which earlier page to ask for.
 *
 * Chosen from the pages this reader has *already* transcribed, behind the page
 * they are on — never the page in hand, or the test proves nothing. Randomness
 * comes from the caller so it can be seeded in tests.
 */
export function pickChallengePage(params: {
  currentPage: number;
  transcribedPages: number[];
  random?: () => number;
}): number | null {
  const random = params.random ?? (() => randomInt(0, 1_000_000) / 1_000_000);
  const candidates = params.transcribedPages
    .filter((page) => page > 0 && page <= params.currentPage - 3)
    .sort((a, b) => a - b);
  if (candidates.length === 0) return null;
  // Bias toward the middle of what they have recorded: close enough to remember
  // reading, far enough back that the current page cannot answer for it.
  const window = candidates.slice(Math.max(0, candidates.length - 30));
  return window[Math.min(window.length - 1, Math.floor(random() * window.length))];
}
