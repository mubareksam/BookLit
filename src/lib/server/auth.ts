import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { readServerStore } from './store';
import { resolveStorageLocation } from './storage';
import { UserProfile } from '../types';

export const SESSION_COOKIE_NAME = 'booklit_session';

/**
 * Session signing key.
 *
 * A session cookie is a signed `userId` — so the key *is* every account's
 * identity. It must therefore never have a value that ships in the repository:
 * an old build signed with a constant, which meant anyone who read this file
 * could mint a cookie for any reader id and open their shelf.
 *
 * The key now comes from BOOKLIT_AUTH_SECRET when the operator sets it (the
 * documented path). When it is unset, Booklit generates a random key once and
 * keeps it in the durable data directory, so deploys do not sign readers out
 * while no public value can be guessed. If neither is possible the process
 * refuses to issue sessions instead of falling back to something forgeable.
 */
const AUTH_SECRET_FILE = 'auth-secret';
let cachedSecret: string | null = null;

function readOrCreateSecret(): string | null {
  const fromEnv = (process.env.BOOKLIT_AUTH_SECRET || process.env.NEXTAUTH_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;

  try {
    const { dir } = resolveStorageLocation();
    const file = path.join(dir, AUTH_SECRET_FILE);
    if (fs.existsSync(file)) {
      const saved = fs.readFileSync(file, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(48).toString('base64url');
    fs.writeFileSync(file, `${generated}\n`, { encoding: 'utf8', mode: 0o600 });
    // One line at boot; never the value itself.
    console.warn(
      '[booklit] BOOKLIT_AUTH_SECRET is not set. Generated a persistent session key in the data directory — set the variable explicitly when you have several instances.'
    );
    return generated;
  } catch {
    return null;
  }
}

export function getAuthSecret(): string {
  if (cachedSecret) return cachedSecret;
  const secret = readOrCreateSecret();
  if (!secret) {
    throw new Error(
      'No session key available. Set BOOKLIT_AUTH_SECRET to a long random string and restart Booklit.'
    );
  }
  cachedSecret = secret;
  return secret;
}

/** True when the operator supplied the key (health checks and diagnostics). */
export function usesConfiguredAuthSecret(): boolean {
  return Boolean((process.env.BOOKLIT_AUTH_SECRET || '').trim());
}

export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signSessionToken(userId: string): string {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
  const payload = `${userId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(payload)
    .digest('base64url');
  return `${Buffer.from(payload).toString('base64url')}.${sig}`;
}

export function verifySessionToken(token?: string | null): string | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, providedSig] = token.split('.');
  if (!encodedPayload || !providedSig) return null;

  try {
    const payload = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const expectedSig = crypto
      .createHmac('sha256', getAuthSecret())
      .update(payload)
      .digest('base64url');

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const [userId, expStr] = payload.split('.');
    const exp = Number(expStr);
    if (!userId || !Number.isFinite(exp) || Date.now() > exp) return null;
    return userId;
  } catch {
    return null;
  }
}

export function attachSessionCookie(res: NextResponse, userId: string): void {
  const token = signSessionToken(userId);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

/**
 * Reads the session from either the web cookie or an `Authorization: Bearer`
 * header. Native clients (Android/Windows) keep the token in the OS keystore and
 * send it as a bearer; browsers keep using the httpOnly cookie. Same token, same
 * signing key, same expiry — one session model.
 */
export function extractSessionToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (match?.[1]) return match[1].trim();
  return req.cookies.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export function getAuthenticatedUser(req: NextRequest): UserProfile | null {
  const token = extractSessionToken(req);
  const userId = verifySessionToken(token);
  if (!userId) return null;

  const store = readServerStore();
  const record = store.accountsById[userId];
  return record?.user ?? null;
}
