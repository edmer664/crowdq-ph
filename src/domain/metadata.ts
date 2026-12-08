export const SITE_NAME = "CrowdQ PH";
export const SITE_LOCALE = "en_PH";
export const SITE_LANGUAGE = "en-PH";
export const SITE_THEME_COLOR = "#0F766E";
export const SITE_BACKGROUND_COLOR = "#F8F7F4";
export const DEFAULT_OG_IMAGE_PATH = "/og-image.png";
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;
export const DEFAULT_OG_IMAGE_ALT =
  "CrowdQ PH — Live crowdsourced queue and service board for Bataan";
export const DEFAULT_ROBOTS =
  "index, follow, max-image-preview:large, max-snippet:-1";

export type OpenGraphType = "website" | "article";

export interface PageMetadataInput {
  title: string;
  description: string;
  requestUrl: string | URL;
  canonicalPath?: string;
  ogUrl?: string;
  ogType?: OpenGraphType;
  ogImage?: string;
  ogImageAlt?: string;
  robots?: string;
}

export interface ResolvedPageMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  siteName: string;
  locale: string;
  ogType: OpenGraphType;
  ogImageUrl: string;
  ogImageType: string;
  ogImageWidth: number;
  ogImageHeight: number;
  ogImageAlt: string;
  twitterCard: "summary_large_image";
  robots: string;
  themeColor: string;
}

export interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq: "always" | "hourly" | "daily" | "weekly" | "monthly";
  priority: number;
}

function normalizePathname(rawPathname: string): string {
  const collapsed = rawPathname.replace(/\/{2,}/g, "/");
  const withLeading = collapsed.startsWith("/") ? collapsed : `/${collapsed}`;
  if (withLeading === "/") {
    return "/";
  }
  return withLeading.replace(/\/+$/, "") || "/";
}

export function normalizeCanonicalUrl(
  requestUrl: string | URL,
  overridePathOrUrl?: string,
): string {
  const base =
    requestUrl instanceof URL ? requestUrl : new URL(requestUrl.toString());
  const target = overridePathOrUrl
    ? new URL(overridePathOrUrl, base.origin)
    : base;
  const pathname = normalizePathname(target.pathname);
  return `${target.origin}${pathname}`;
}

export function resolveAbsoluteAssetUrl(
  requestUrl: string | URL,
  assetPathOrUrl: string,
): string {
  const base =
    requestUrl instanceof URL ? requestUrl : new URL(requestUrl.toString());
  const resolved = new URL(assetPathOrUrl, base.origin);
  return resolved.href;
}

export function buildPageMetadata(
  input: PageMetadataInput,
): ResolvedPageMetadata {
  const canonicalUrl = normalizeCanonicalUrl(
    input.requestUrl,
    input.ogUrl || input.canonicalPath,
  );
  const ogImageUrl = resolveAbsoluteAssetUrl(
    input.requestUrl,
    input.ogImage || DEFAULT_OG_IMAGE_PATH,
  );

  return {
    title: input.title.trim(),
    description: input.description.trim(),
    canonicalUrl,
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    ogType: input.ogType ?? "website",
    ogImageUrl,
    ogImageType: ogImageUrl.endsWith(".png")
      ? "image/png"
      : ogImageUrl.endsWith(".jpg") || ogImageUrl.endsWith(".jpeg")
        ? "image/jpeg"
        : "image/png",
    ogImageWidth: DEFAULT_OG_IMAGE_WIDTH,
    ogImageHeight: DEFAULT_OG_IMAGE_HEIGHT,
    ogImageAlt: (input.ogImageAlt || DEFAULT_OG_IMAGE_ALT).trim(),
    twitterCard: "summary_large_image",
    robots: (input.robots || DEFAULT_ROBOTS).trim(),
    themeColor: SITE_THEME_COLOR,
  };
}

export function buildRobotsTxt(origin: string): string {
  const cleanOrigin = new URL(origin).origin;
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "",
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    "",
  ].join("\n");
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function resolveGaMeasurementId(rawId?: string | null): string | null {
  if (!rawId) {
    return null;
  }
  const trimmed = rawId.trim().toUpperCase();
  return /^G-[A-Z0-9]{4,20}$/.test(trimmed) ? trimmed : null;
}

export function buildSitemapXml(
  origin: string,
  entries: SitemapEntry[],
): string {
  const cleanOrigin = new URL(origin).origin;
  const seen = new Set<string>();
  const urlNodes: string[] = [];

  for (const entry of entries) {
    const loc = normalizeCanonicalUrl(cleanOrigin, entry.path);
    if (seen.has(loc)) {
      continue;
    }
    seen.add(loc);

    const priority = Math.max(0, Math.min(1, entry.priority)).toFixed(1);
    const parts = [
      `    <loc>${escapeXml(loc)}</loc>`,
      ...(entry.lastmod
        ? [`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`]
        : []),
      `    <changefreq>${entry.changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
    ];
    urlNodes.push(`  <url>\n${parts.join("\n")}\n  </url>`);
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlNodes,
    "</urlset>",
    "",
  ].join("\n");
}
