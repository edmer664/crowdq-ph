import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  buildPageMetadata,
  buildRobotsTxt,
  buildSitemapXml,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_WIDTH,
  normalizeCanonicalUrl,
  resolveGaMeasurementId,
  SITE_BACKGROUND_COLOR,
  SITE_THEME_COLOR,
} from "@/domain/metadata";

const ROOT = resolve(process.cwd());
const PUBLIC_DIR = resolve(ROOT, "public");

function readPngDimensions(filePath: string): {
  width: number;
  height: number;
} {
  const buf = readFileSync(filePath);
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(buf.subarray(0, 8).equals(pngSignature)).toBe(true);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe("Formal Verification: PWA Manifest, Favicons & OG Assets", () => {
  const manifestPath = resolve(PUBLIC_DIR, "manifest.webmanifest");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    id: string;
    name: string;
    short_name: string;
    description: string;
    lang: string;
    dir: string;
    start_url: string;
    scope: string;
    display: string;
    background_color: string;
    theme_color: string;
    icons: Array<{
      src: string;
      sizes: string;
      type: string;
      purpose?: string;
    }>;
    shortcuts?: Array<{
      name: string;
      url: string;
      icons?: Array<{ src: string; sizes: string; type: string }>;
    }>;
  };

  it("satisfies installable PWA manifest standards with separate any and maskable PNG icons", () => {
    expect(manifest.id).toBe("/board");
    expect(manifest.start_url).toBe("/board");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.lang).toBe("en-PH");
    expect(manifest.dir).toBe("ltr");
    expect(manifest.background_color).toBe(SITE_BACKGROUND_COLOR);
    expect(manifest.theme_color).toBe(SITE_THEME_COLOR);

    for (const icon of manifest.icons) {
      expect(icon.purpose).not.toBe("any maskable");
      const assetPath = resolve(PUBLIC_DIR, icon.src.replace(/^\//, ""));
      expect(existsSync(assetPath), `Missing icon file: ${icon.src}`).toBe(
        true,
      );

      if (icon.type === "image/png") {
        const [expectedW, expectedH] = icon.sizes.split("x").map(Number);
        const actual = readPngDimensions(assetPath);
        expect(actual.width).toBe(expectedW);
        expect(actual.height).toBe(expectedH);
      }
    }

    const hasIcon = (sizes: string, purpose: string) =>
      manifest.icons.some(
        (icon) =>
          icon.type === "image/png" &&
          icon.sizes === sizes &&
          icon.purpose === purpose,
      );

    expect(hasIcon("192x192", "any")).toBe(true);
    expect(hasIcon("512x512", "any")).toBe(true);
    expect(hasIcon("192x192", "maskable")).toBe(true);
    expect(hasIcon("512x512", "maskable")).toBe(true);

    expect(manifest.shortcuts?.length).toBeGreaterThanOrEqual(2);
    for (const shortcut of manifest.shortcuts ?? []) {
      for (const icon of shortcut.icons ?? []) {
        const assetPath = resolve(PUBLIC_DIR, icon.src.replace(/^\//, ""));
        expect(existsSync(assetPath)).toBe(true);
      }
    }
  });

  it("provides valid multi-platform favicons and a 1200x630 Open Graph PNG", () => {
    const icoPath = resolve(PUBLIC_DIR, "favicon.ico");
    expect(existsSync(icoPath)).toBe(true);
    const icoBuf = readFileSync(icoPath);
    expect(icoBuf.readUInt16LE(0)).toBe(0);
    expect(icoBuf.readUInt16LE(2)).toBe(1);
    expect(icoBuf.readUInt16LE(4)).toBeGreaterThanOrEqual(3);

    const expectedPngs: Array<[string, number, number]> = [
      ["favicon-16x16.png", 16, 16],
      ["favicon-32x32.png", 32, 32],
      ["apple-touch-icon.png", 180, 180],
      ["icon-192.png", 192, 192],
      ["icon-512.png", 512, 512],
      ["icon-maskable-192.png", 192, 192],
      ["icon-maskable-512.png", 512, 512],
      ["og-image.png", DEFAULT_OG_IMAGE_WIDTH, DEFAULT_OG_IMAGE_HEIGHT],
    ];

    for (const [fileName, width, height] of expectedPngs) {
      const fullPath = resolve(PUBLIC_DIR, fileName);
      expect(existsSync(fullPath), `Missing asset: ${fileName}`).toBe(true);
      expect(readPngDimensions(fullPath)).toEqual({ width, height });
    }
  });

  it("keeps service worker shell assets in sync and scopes fetch handling to same-origin non-API GETs", () => {
    const swSource = readFileSync(resolve(PUBLIC_DIR, "sw.js"), "utf8");
    expect(swSource).toContain("url.origin !== self.location.origin");
    expect(swSource).toMatch(/url\.pathname\.startsWith\(['"]\/api\/['"]\)/);

    const assetMatches = [...swSource.matchAll(/['"](\/[^'"]+)['"]/g)].map(
      (m) => m[1],
    );
    const shellPaths = assetMatches.filter((p) => p !== "/api/");
    expect(shellPaths.length).toBeGreaterThanOrEqual(4);
    for (const rel of shellPaths) {
      const fullPath = resolve(PUBLIC_DIR, rel.replace(/^\//, ""));
      expect(existsSync(fullPath), `Missing SW shell asset: ${rel}`).toBe(true);
    }
  });

  it("renders required SEO, favicon, PWA, Open Graph, and Twitter tags in BaseLayout", () => {
    const layout = readFileSync(
      resolve(ROOT, "src/layouts/BaseLayout.astro"),
      "utf8",
    );
    const requiredSnippets = [
      'rel="canonical"',
      'name="robots"',
      'name="geo.region"',
      'name="apple-mobile-web-app-capable"',
      'name="apple-mobile-web-app-title"',
      'rel="icon" href="/favicon.ico"',
      'rel="icon" type="image/svg+xml" href="/icon.svg"',
      'sizes="32x32" href="/favicon-32x32.png"',
      'sizes="16x16" href="/favicon-16x16.png"',
      'rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"',
      'rel="manifest" href="/manifest.webmanifest"',
      'property="og:locale"',
      'property="og:image"',
      'property="og:image:width"',
      'property="og:image:height"',
      'property="og:image:alt"',
      'name="twitter:card"',
      'name="twitter:image"',
      'name="twitter:image:alt"',
    ];
    for (const snippet of requiredSnippets) {
      expect(layout, `Missing BaseLayout metadata tag: ${snippet}`).toContain(
        snippet,
      );
    }
  });
});

describe("Formal Verification: SEO & Metadata Builders", () => {
  const slugArb = fc.stringMatching(/^[a-z0-9-]{1,32}$/);

  it("normalizeCanonicalUrl is idempotent and strips query parameters and hash fragments", () => {
    fc.assert(
      fc.property(
        fc.array(slugArb, { minLength: 0, maxLength: 3 }),
        fc.stringMatching(/^[a-z0-9=&_-]{0,24}$/),
        fc.stringMatching(/^[a-z0-9_-]{0,16}$/),
        (segments, query, hash) => {
          const rawPath =
            segments.length === 0 ? "/" : `/${segments.join("/")}/`;
          const rawUrl = `https://crowdq.ph${rawPath}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
          const normalized = normalizeCanonicalUrl(rawUrl);

          expect(normalized).not.toContain("?");
          expect(normalized).not.toContain("#");
          expect(normalizeCanonicalUrl(normalized)).toBe(normalized);
          if (segments.length > 0) {
            expect(normalized.endsWith("/")).toBe(false);
          } else {
            expect(normalized).toBe("https://crowdq.ph/");
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("buildPageMetadata always produces absolute canonical and OG image URLs", () => {
    fc.assert(
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 80 })
          .filter((s) => s.trim().length > 0),
        fc
          .string({ minLength: 1, maxLength: 160 })
          .filter((s) => s.trim().length > 0),
        slugArb,
        (title, description, slug) => {
          const meta = buildPageMetadata({
            title,
            description,
            requestUrl: `https://crowdq.ph/place/${slug}?utm_source=fb`,
            canonicalPath: `/place/${slug}`,
          });

          expect(meta.canonicalUrl).toBe(`https://crowdq.ph/place/${slug}`);
          expect(meta.ogImageUrl).toBe("https://crowdq.ph/og-image.png");
          expect(meta.twitterCard).toBe("summary_large_image");
          expect(meta.ogImageWidth).toBe(1200);
          expect(meta.ogImageHeight).toBe(630);
          expect(meta.locale).toBe("en_PH");
        },
      ),
      { numRuns: 100 },
    );
  });

  it("buildRobotsTxt disallows /api/ and references the absolute sitemap URL", () => {
    const robots = buildRobotsTxt("https://crowdq.ph/anything");
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Disallow: /api/");
    expect(robots).toContain("Sitemap: https://crowdq.ph/sitemap.xml");
  });

  it("buildSitemapXml deduplicates paths, clamps priorities, and produces valid XML", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            slug: slugArb,
            priority: fc.double({ min: -2, max: 3, noNaN: true }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        (items) => {
          const entries = items.map((item) => ({
            path: `/place/${item.slug}`,
            changefreq: "daily" as const,
            priority: item.priority,
          }));
          const xml = buildSitemapXml("https://crowdq.ph", entries);
          const uniqueSlugs = new Set(items.map((item) => item.slug));
          const locMatches = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)];

          expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(
            true,
          );
          expect(locMatches).toHaveLength(uniqueSlugs.size);
          for (const match of locMatches) {
            expect(match[1].startsWith("https://crowdq.ph/place/")).toBe(true);
          }

          const priorityMatches = [
            ...xml.matchAll(/<priority>([^<]+)<\/priority>/g),
          ];
          for (const match of priorityMatches) {
            const val = Number(match[1]);
            expect(val).toBeGreaterThanOrEqual(0);
            expect(val).toBeLessThanOrEqual(1);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("validates GA4 measurement IDs strictly and rejects unsafe inputs", () => {
    expect(resolveGaMeasurementId(" g-abc123xyz0 ")).toBe("G-ABC123XYZ0");
    expect(resolveGaMeasurementId("G-1234567890")).toBe("G-1234567890");
    expect(resolveGaMeasurementId("")).toBeNull();
    expect(resolveGaMeasurementId(null)).toBeNull();
    expect(resolveGaMeasurementId("G-12';alert(1);//")).toBeNull();
    expect(resolveGaMeasurementId("UA-12345-1")).toBeNull();

    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9]{4,16}$/), (suffix) => {
        const resolved = resolveGaMeasurementId(`g-${suffix}`);
        expect(resolved).toBe(`G-${suffix.toUpperCase()}`);
      }),
    );
  });
});
