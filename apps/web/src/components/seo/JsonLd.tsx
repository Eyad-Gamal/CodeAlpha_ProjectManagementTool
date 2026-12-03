import React from 'react';

interface JsonLdProps {
  data: Record<string, unknown>;
}

/**
 * Safely embeds Schema.org JSON-LD structured data for rich search results.
 * Escapes `<` to `\u003c` to guarantee zero script-tag breakout risk.
 */
export function JsonLd({ data }: JsonLdProps) {
  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}
