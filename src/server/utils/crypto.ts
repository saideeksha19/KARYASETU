import crypto from 'node:crypto';
import { z } from 'zod';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;
const SESSION_TOKEN_BYTES = 32;

export const passwordInputSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .refine((val) => /[a-z]/.test(val), {
    message: 'Password must include at least one lowercase letter.',
  })
  .refine((val) => /[A-Z]/.test(val), {
    message: 'Password must include at least one uppercase letter.',
  })
  .refine((val) => /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(val), {
    message: 'Password must include at least one number or symbol.',
  });

function deriveScryptKey(
  password: string,
  salt: Buffer,
  N: number,
  r: number,
  p: number,
  keylen: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      keylen,
      { N, r, p, maxmem: 64 * 1024 * 1024 },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

/**
 * Hashes a plaintext password using Node.js crypto.scrypt with a unique random salt.
 * Output format: scrypt$N=16384,r=8,p=1$<saltBase64Url>$<hashBase64Url>
 */
export async function hashPassword(password: string): Promise<string> {
  const validated = passwordInputSchema.parse(password);
  const salt = crypto.randomBytes(SALT_BYTES);
  const derivedKey = await deriveScryptKey(
    validated,
    salt,
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    SCRYPT_KEYLEN
  );

  return [
    'scrypt',
    `N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}`,
    salt.toString('base64url'),
    derivedKey.toString('base64url'),
  ].join('$');
}

/**
 * Verifies a plaintext password against a stored scrypt hash using crypto.timingSafeEqual.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!password || typeof password !== 'string' || password.length > 128) {
    return false;
  }
  if (!storedHash || typeof storedHash !== 'string') {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') {
    return false;
  }

  const paramMatch = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
  if (!paramMatch) {
    return false;
  }

  const N = Number(paramMatch[1]);
  const r = Number(paramMatch[2]);
  const p = Number(paramMatch[3]);
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    r < 1 ||
    p < 1
  ) {
    return false;
  }

  const salt = Buffer.from(parts[2], 'base64url');
  const expectedKey = Buffer.from(parts[3], 'base64url');
  if (salt.length < 8 || expectedKey.length < 16) {
    return false;
  }

  try {
    const derivedKey = await deriveScryptKey(
      password,
      salt,
      N,
      r,
      p,
      expectedKey.length
    );
    if (derivedKey.length !== expectedKey.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedKey, expectedKey);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}
