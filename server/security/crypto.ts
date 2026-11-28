import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const KEY_DIR = process.env.LUMA_DATA_DIR || path.resolve(process.cwd(), '.luma-data');
const KEY_FILE = path.join(KEY_DIR, '.master.key');

let cachedMasterKey: Buffer | null = null;

/**
 * Resolves a stable 32-byte AES-256 key for encrypting credentials at rest.
 * Priority:
 *   1. LUMA_ENCRYPTION_KEY env var (hex 64 chars or passphrase hashed via SHA-256)
 *   2. Persisted .luma-data/.master.key (0600 file generated on first server boot)
 *   3. Ephemeral process key fallback (for read-only filesystems)
 */
export function getMasterEncryptionKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const envKey = process.env.LUMA_ENCRYPTION_KEY?.trim();
  if (envKey && !envKey.startsWith('MY_')) {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
      cachedMasterKey = Buffer.from(envKey, 'hex');
      return cachedMasterKey;
    }
    cachedMasterKey = crypto.createHash('sha256').update(envKey, 'utf8').digest();
    return cachedMasterKey;
  }

  try {
    if (!fs.existsSync(KEY_DIR)) {
      fs.mkdirSync(KEY_DIR, { recursive: true, mode: 0o700 });
    }
    if (fs.existsSync(KEY_FILE)) {
      const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedMasterKey = Buffer.from(hex, 'hex');
        return cachedMasterKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
    cachedMasterKey = generated;
    return cachedMasterKey;
  } catch {
    cachedMasterKey = crypto.randomBytes(32);
    return cachedMasterKey;
  }
}

export function resetCachedMasterKeyForTests(): void {
  cachedMasterKey = null;
}

export interface EncryptedBlob {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

export function encryptSecret(plaintext: string): EncryptedBlob {
  const key = getMasterEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: 1,
  };
}

export function decryptSecret(blob: Pick<EncryptedBlob, 'ciphertext' | 'iv' | 'authTag'>): string {
  const key = getMasterEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(blob.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(blob.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(blob.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

// ---------------------------------------------------------------------------
// OAuth 2.0 PKCE + Signed State
// ---------------------------------------------------------------------------

export function generateCodeVerifier(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function computeCodeChallengeS256(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export interface OAuthStatePayload {
  nonce: string;
  userId: string;
  appId: string;
  exp: number;
}

export function signOAuthState(payload: OAuthStatePayload): string {
  const key = getMasterEncryptionKey();
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyOAuthState(stateToken: string): OAuthStatePayload | null {
  if (!stateToken || typeof stateToken !== 'string') return null;
  const parts = stateToken.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const key = getMasterEncryptionKey();
  const expectedSig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OAuthStatePayload;
    if (!parsed.nonce || !parsed.userId || !parsed.appId || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// HMAC Webhook Verification
// ---------------------------------------------------------------------------

export function computeWebhookHmac(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export function verifyWebhookSignature(
  rawBody: string,
  secret: string,
  providedSignature?: string,
  providedBodySecret?: string
): boolean {
  if (!secret) return false;
  if (providedSignature) {
    const clean = providedSignature.replace(/^sha256=/i, '').trim().toLowerCase();
    const expected = computeWebhookHmac(rawBody, secret).toLowerCase();
    const a = Buffer.from(clean, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  if (providedBodySecret) {
    const a = Buffer.from(providedBodySecret.trim(), 'utf8');
    const b = Buffer.from(secret.trim(), 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// SSRF Guard for Remote MCP & Bridge URLs
// ---------------------------------------------------------------------------

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) return isPrivateOrReservedIpv4(normalized);
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fe80:')) return true; // link-local
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // unique local
    if (normalized.startsWith('::ffff:')) {
      const v4 = normalized.slice(7);
      if (net.isIPv4(v4)) return isPrivateOrReservedIpv4(v4);
    }
    return false;
  }
  return true;
}

export interface SsrfCheckResult {
  ok: boolean;
  url?: URL;
  reason?: string;
}

export async function validateRemoteUrl(
  rawUrl: string,
  options?: { allowLocalhost?: boolean; skipDnsLookup?: boolean }
): Promise<SsrfCheckResult> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, reason: 'URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Malformed URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: `Disallowed URL protocol "${parsed.protocol}". Only http/https allowed.` };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded URL credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { ok: false, reason: 'URL hostname is missing.' };
  }

  const allowLocal = Boolean(options?.allowLocalhost);

  if (!allowLocal) {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      return { ok: false, reason: `Blocked internal/loopback hostname "${host}" (SSRF policy).` };
    }

    if (net.isIP(host) && isPrivateOrReservedIp(host)) {
      return { ok: false, reason: `Blocked private or reserved IP address "${host}" (SSRF policy).` };
    }

    if (!options?.skipDnsLookup && !net.isIP(host)) {
      try {
        const resolved = await dns.lookup(host, { all: true });
        for (const addr of resolved) {
          if (isPrivateOrReservedIp(addr.address)) {
            return {
              ok: false,
              reason: `Hostname "${host}" resolves to private IP "${addr.address}" (SSRF policy).`,
            };
          }
        }
      } catch {
        // If DNS fails in offline environment, continue to fetch which will return a clean network error,
        // unless strict mode requires DNS resolution.
      }
    }
  }

  return { ok: true, url: parsed };
}

// ---------------------------------------------------------------------------
// Secret Redaction for Logs & AI Prompts
// ---------------------------------------------------------------------------

const SENSITIVE_KEY_RE =
  /(api_?key|api_?secret|secret|token|password|passphrase|authorization|private_?key|webhook_?secret|client_?secret|code_?verifier)/i;

export function redactSecrets(input: unknown): unknown {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input
      .replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9]{10,}|xox[baprs]-[A-Za-z0-9-]{8,})\b/g, '[REDACTED]')
      .replace(/\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED_BOT_TOKEN]')
      .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [REDACTED]');
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSecrets(item));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = typeof v === 'string' && v.length > 0 ? '[REDACTED]' : null;
      } else {
        out[k] = redactSecrets(v);
      }
    }
    return out;
  }
  return input;
}

// ---------------------------------------------------------------------------
// Scoped User Extraction & Sliding-Window Rate Limiter
// ---------------------------------------------------------------------------

export function getScopedUserId(req: Request): string {
  const headerUser = req.header('x-luma-user-id')?.trim();
  if (headerUser && /^[a-zA-Z0-9._-]{2,64}$/.test(headerUser)) {
    return headerUser;
  }
  return 'default-operator';
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${getScopedUserId(req)}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const bucket = buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
    if (bucket.timestamps.length >= maxRequests) {
      res.status(429).json({
        ok: false,
        error: 'Rate limit exceeded. Please wait briefly before retrying.',
      });
      return;
    }
    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    next();
  };
}
