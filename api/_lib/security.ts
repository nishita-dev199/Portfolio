import crypto from 'node:crypto';
import type { ApiRequest, ApiResponse } from './http.js';
import { sendJson } from './http.js';

const SESSION_COOKIE_NAME = 'portfolio_admin_session';
const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

// Best-effort per-instance login rate limiter (5 attempts per 15 minutes per IP)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function getClientIp(req: ApiRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);

  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }

  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);

  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }

  entry.count += 1;
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}

export function verifyGithubSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }

  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) {
    return false;
  }

  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(`${prefix}${expectedHex}`, 'utf8');
  const providedBuf = Buffer.from(signatureHeader, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyAdminPassword(password: string): boolean {
  if (!password) {
    return false;
  }

  const storedHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (storedHash) {
    // Expected format: scrypt:<saltHex>:<derivedKeyHex>
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      return false;
    }

    const [, saltHex, hashHex] = parts;
    const expectedKey = Buffer.from(hashHex, 'hex');
    const derivedKey = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expectedKey.length);
    if (derivedKey.length !== expectedKey.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedKey, expectedKey);
  }

  const plainPassword = process.env.ADMIN_PASSWORD;
  if (!plainPassword) {
    return false;
  }

  // Hash both values before timingSafeEqual so lengths match without leaking length
  const providedDigest = crypto.createHash('sha256').update(password, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(plainPassword, 'utf8').digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET environment variable must be set (at least 16 characters).');
  }
  return secret;
}

export function createSessionToken(secret: string, ttlSeconds = DEFAULT_SESSION_TTL_SECONDS): string {
  const payload = {
    role: 'admin',
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string | undefined, secret: string): boolean {
  if (!token) {
    return false;
  }

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) {
    return false;
  }

  const encoded = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);
  if (!encoded || !signature) {
    return false;
  }

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const providedBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== 'admin' || typeof parsed.exp !== 'number') {
      return false;
    }
    return parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function parseCookies(req: ApiRequest): Record<string, string> {
  if (req.cookies) {
    return req.cookies;
  }

  const cookieHeader = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!cookieHeader) {
    return result;
  }

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function isSecureRequest(req: ApiRequest): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim() === 'https';
  }
  return process.env.NODE_ENV === 'production';
}

export function buildSessionCookie(req: ApiRequest, token: string, ttlSeconds = DEFAULT_SESSION_TTL_SECONDS): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${ttlSeconds}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie(req: ApiRequest): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function isAdminAuthenticated(req: ApiRequest): boolean {
  try {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE_NAME];
    const secret = getSessionSecret();
    return verifySessionToken(token, secret);
  } catch {
    return false;
  }
}

export function requireAdmin(req: ApiRequest, res: ApiResponse): boolean {
  if (!isAdminAuthenticated(req)) {
    sendJson(res, 401, { error: 'Unauthorized. Please sign in.' });
    return false;
  }
  return true;
}

export function sanitizeUrl(value: unknown, fallback = '#'): string {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed === '#') {
    return '#';
  }

  // Allow safe relative asset paths like /images/demo.png
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }

  return fallback;
}

export function sanitizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) {
    return [];
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of tags) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().slice(0, 32);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(tag);
    if (cleaned.length >= 10) break;
  }
  return cleaned;
}

export type ProjectStatus = 'pending' | 'approved' | 'rejected';

export function isValidStatus(value: unknown): value is ProjectStatus {
  return value === 'pending' || value === 'approved' || value === 'rejected';
}
