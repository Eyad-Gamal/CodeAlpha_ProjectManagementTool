import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${siteUrl}/features`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.85,
    },
  ];

  // Dynamically include public read-only showcase boards for organic SEO discovery
  try {
    const res = await fetch(`${apiUrl}/api/v1/public/projects/sitemap-slugs`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: Array<{ slug: string; updatedAt: string }> };
      const dynamicBoards: MetadataRoute.Sitemap = (json.data ?? []).map((p) => ({
        url: `${siteUrl}/b/${p.slug}`,
        lastModified: new Date(p.updatedAt),
        changeFrequency: 'daily',
        priority: 0.7,
      }));
      return [...staticRoutes, ...dynamicBoards];
    }
  } catch {
    // Graceful fallback when API is offline during static build
  }

  return staticRoutes;
}
