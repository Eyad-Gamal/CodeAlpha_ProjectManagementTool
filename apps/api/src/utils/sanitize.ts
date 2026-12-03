import sanitizeHtml from 'sanitize-html';
import crypto from 'node:crypto';

/**
 * Strips all dangerous HTML/script payloads while keeping plain text / safe formatting.
 */
export function sanitizeUserText(input: string): string {
  return sanitizeHtml(input, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
  }).trim();
}

export function generateProjectSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'project'}-${suffix}`;
}

export interface DetectedFileType {
  mimeType: string;
  extension: string;
}

/**
 * Magic-bytes validation for uploaded attachments.
 * Explicitly blocks SVG, HTML, JS, EXE, and spoofed Content-Type headers.
 */
export function detectAllowedFileMagicBytes(buffer: Buffer, originalName: string): DetectedFileType | null {
  if (buffer.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: '.webp' };
  }

  // PDF: %PDF-
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', extension: '.pdf' };
  }

  // Plain text (.txt / .md / .csv): ensure no null bytes & no HTML/script tags
  const ext = originalName.toLowerCase().slice(originalName.lastIndexOf('.'));
  if (ext === '.txt' || ext === '.md') {
    const hasNullByte = buffer.includes(0x00);
    if (!hasNullByte) {
      const sample = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('utf8').toLowerCase();
      if (!sample.includes('<script') && !sample.includes('<svg') && !sample.includes('<!doctype html')) {
        return { mimeType: 'text/plain', extension: ext };
      }
    }
  }

  return null;
}

export function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'attachment';
}
