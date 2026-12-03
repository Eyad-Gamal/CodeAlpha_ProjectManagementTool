import crypto from 'node:crypto';
import { env } from '../config/env';

// OWASP-recommended Argon2id parameters (lighter in automated tests for speed)
const ARGON2_MEMORY = env.NODE_ENV === 'test' ? 16384 : 65536; // 64 MiB in dev/prod
const ARGON2_PASSES = env.NODE_ENV === 'test' ? 2 : 3;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LEN = 32;

function runArgon2id(
  password: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const argon2Fn = (crypto as unknown as {
      argon2: (
        algorithm: 'argon2id',
        params: {
          message: string;
          nonce: Buffer;
          parallelism: number;
          tagLength: number;
          memory: number;
          passes: number;
        },
        cb: (err: Error | null, derivedKey: Buffer) => void
      ) => void;
    }).argon2;

    argon2Fn(
      'argon2id',
      {
        message: password,
        nonce: salt,
        parallelism,
        tagLength,
        memory,
        passes,
      },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

/**
 * Hashes a password with native Node.js Argon2id in standard PHC string format.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await runArgon2id(
    password,
    salt,
    ARGON2_MEMORY,
    ARGON2_PASSES,
    ARGON2_PARALLELISM,
    ARGON2_TAG_LEN
  );
  return `$argon2id$v=19$m=${ARGON2_MEMORY},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${salt.toString(
    'base64'
  )}$${derived.toString('base64')}`;
}

/**
 * Verifies a password using constant-time comparison to prevent timing side-channels.
 */
export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const parts = encodedHash.split('$');
  if (parts.length !== 6 || parts[1] !== 'argon2id') {
    return false;
  }
  const paramMap = new Map<string, number>();
  for (const pair of parts[3].split(',')) {
    const [k, v] = pair.split('=');
    paramMap.set(k, Number(v));
  }
  const memory = paramMap.get('m') ?? ARGON2_MEMORY;
  const passes = paramMap.get('t') ?? ARGON2_PASSES;
  const parallelism = paramMap.get('p') ?? ARGON2_PARALLELISM;
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');

  const actual = await runArgon2id(password, salt, memory, passes, parallelism, expected.length);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

// Precomputed dummy hash to equalize login timing when email does not exist (anti-user-enumeration)
let cachedDummyHash: string | null = null;
export async function dummyPasswordVerify(password: string): Promise<void> {
  if (!cachedDummyHash) {
    cachedDummyHash = await hashPassword('DummyP@sswordForTimingEqualization!2026');
  }
  await verifyPassword(password, cachedDummyHash);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function computeWeakETag(input: string): string {
  const digest = crypto.createHash('sha256').update(input).digest('base64url').slice(0, 22);
  return `W/"${digest}"`;
}
