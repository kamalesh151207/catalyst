import crypto from 'node:crypto';
import { env } from '../config/env.js';

type Argon2Module = typeof import('argon2');
let argon2Cache: Argon2Module | null | undefined;

async function getArgon2(): Promise<Argon2Module | null> {
  if (argon2Cache !== undefined) return argon2Cache;
  try {
    const mod = await import('argon2');
    argon2Cache = (mod.default || mod) as Argon2Module;
  } catch {
    argon2Cache = null;
  }
  return argon2Cache;
}

function scryptAsync(plain: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(plain, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(plain: string): Promise<string> {
  const argon2 = await getArgon2();
  if (argon2) {
    return argon2.hash(plain, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(plain, salt);
  return `$scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    if (hash.startsWith('$scrypt$')) {
      const parts = hash.split('$');
      if (parts.length !== 4) return false;
      const [, , salt, expectedHex] = parts;
      const derived = await scryptAsync(plain, salt);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(derived, expectedBuf);
    }
    const argon2 = await getArgon2();
    if (!argon2) return false;
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', env.sessionSecret).update(token).digest('hex');
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateNumericOtp(digits = 6): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'organization'
  );
}
