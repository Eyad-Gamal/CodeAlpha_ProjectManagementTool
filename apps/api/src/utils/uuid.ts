import crypto from 'node:crypto';

let lastTimestamp = 0;
let sequence = 0;

/**
 * Generates an RFC 9562 monotonic UUIDv7.
 * Benefits:
 * 1. Cryptographically unpredictable (prevents sequential ID enumeration / IDOR probing).
 * 2. Time-ordered prefix (prevents B-Tree index fragmentation in PostgreSQL / SQLite).
 */
export function generateUuidV7(): string {
  let now = Date.now();
  if (now === lastTimestamp) {
    sequence = (sequence + 1) & 0x0fff;
    if (sequence === 0) {
      now += 1;
    }
  } else {
    sequence = crypto.randomBytes(2).readUInt16BE(0) & 0x0fff;
  }
  lastTimestamp = now;

  const bytes = crypto.randomBytes(16);
  // 48-bit big-endian Unix timestamp in milliseconds
  bytes[0] = Math.floor(now / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(now / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(now / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(now / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(now / 2 ** 8) & 0xff;
  bytes[5] = now & 0xff;

  // Version 7 (0111) + 12-bit monotonic sequence
  bytes[6] = 0x70 | ((sequence >> 8) & 0x0f);
  bytes[7] = sequence & 0xff;

  // RFC 4122 Variant (10xx)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
