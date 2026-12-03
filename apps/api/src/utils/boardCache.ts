import zlib from 'node:zlib';
import crypto from 'node:crypto';
import type { ProjectRole } from '@pmt/shared';
import { getCache } from '../config/cache';

const VERSION_TTL_SECONDS = 86_400; // 24h
const BOARD_CACHE_TTL_SECONDS = 60; // 60s (versioned key prevents stale reads)

function versionKey(projectId: string): string {
  return `bv:${projectId}`;
}

export async function bumpBoardVersion(projectId: string): Promise<void> {
  await getCache().incr(versionKey(projectId), VERSION_TTL_SECONDS);
}

export interface CachedBoardPayload {
  etag: string;
  jsonBuffer: Buffer;
  gzipBuffer: Buffer;
}

/**
 * Versioned Cache-Aside for GET /projects/:projectId/board with pre-computed ETag & Gzip.
 * Keyed by (projectId, myRole, version) so any mutation bumps version and eliminates stale race conditions.
 */
export async function getOrBuildCachedBoard(
  projectId: string,
  myRole: ProjectRole,
  buildFn: () => Promise<unknown>
): Promise<CachedBoardPayload> {
  const cache = getCache();
  const ver = (await cache.get(versionKey(projectId))) ?? '0';
  const key = `board:${projectId}:${myRole}:${ver}`;

  const hit = await cache.get(key);
  if (hit) {
    const parsed = JSON.parse(hit) as { etag: string; json: string; gz: string };
    return {
      etag: parsed.etag,
      jsonBuffer: Buffer.from(parsed.json, 'base64'),
      gzipBuffer: Buffer.from(parsed.gz, 'base64'),
    };
  }

  const envelope = await buildFn();
  const jsonBuffer = Buffer.from(JSON.stringify(envelope), 'utf8');
  const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
  const etag = `W/"${crypto.createHash('sha256').update(jsonBuffer).digest('base64url').slice(0, 22)}"`;

  await cache.set(
    key,
    JSON.stringify({
      etag,
      json: jsonBuffer.toString('base64'),
      gz: gzipBuffer.toString('base64'),
    }),
    BOARD_CACHE_TTL_SECONDS
  );

  return { etag, jsonBuffer, gzipBuffer };
}
