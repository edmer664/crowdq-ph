# CrowdQ PH Feature Map

CrowdQ PH is a real-time, crowdsourced queue and service availability board for Bataan, Philippines. It is built with Astro (SSR on Netlify), React, TypeScript, Zod, Neon Postgres, and Netlify Blobs.

## Core User Features

### 1. Live Queue Board & Universal Discovery

- **Landing page & live preview (`/`)**: Awwwards-inspired editorial landing page on warm stone (`#F3F2EC`) framing CrowdQ PH's nationwide Philippine queue mission with a Bataan-first Phase 1 rollout; includes direct hero search and quick errand shortcuts, live Bataan queue preview frame, embedded 30-second explainer video (`public/explainer.mp4` + `public/explainer-poster.jpg`), combined principles and signal legend, 3-phase rollout roadmap (Bataan live -> Central Luzon -> Nationwide) with legend-backed expansion matrix, hover-illuminated Bataan category directory index, 12-town pill grid, and links to `/status` and `/saved`; redirects legacy `/?q=...` queries to `/board?q=...`.
- **System status page (`/status`)**: Dedicated system-wide 90-minute queue posture and Bataan coverage summary page linked from the landing page (`src/pages/status.astro`), keeping overall telemetry out of the `/board` app flow.
- **Board view (`/board`)**: Warm-stone organic mobile-first app UI with circular header chrome, warm-sand category pill tabs, pinned **Saved Places** section at the top of the cards, individual rounded white place cards (`24px` radius), floating bottom pill navigation dock with lime active highlight, deep links (`?q=`, `?town=`, `?category=`), and search clear control.
- **Universal intent search**: Matches queries across place name, municipality, address, category label, service tags (e.g., `rabies`, `nbi`, `police clearance`, `sss`, `ayuda`), and latest crowd note.
- **Location & town filtering**:
  - Client-side **Near me** sorting by default on `/board` (when no explicit `?town=` filter is set) and `/saved` using browser Geolocation API and Haversine distance sorting (coordinates stay on-device), automatically loading the OpenStreetMap Bataan nearby establishment catalog and falling back silently if location permission is declined.
  - **Include nearby places** toggle (`GET /api/nearby`) that lazy-loads 472 deduplicated Bataan OpenStreetMap establishments (banks, pharmacies, clinics, groceries, fast food, transport hubs, barangay/government offices) with paginated rendering (40 rows per page) and ODbL attribution.
  - **Municipality filter** across all 12 Bataan municipalities, persisted in `localStorage` (`crowdq_ph_my_town_v1`).
- **Saved / favorite locations (local-first PWA)**: Bookmark any seeded, community, or OpenStreetMap place from `/board` or `/place/:slug` into `localStorage` (`crowdq_ph_saved_places_v1`, up to 50 places) with zero accounts or login required; pins a live quick-glance **Saved Places** section at the top of `/board` and provides a dedicated `/saved` page (`SavedPlacesView`) with a saved-only **Live Queue Status** summary bar and status filter, accessible from the bottom dock and PWA app shortcuts.
  - **Category tabs**: `All`, `Live now`, `Health & Pharmacies`, `Gov Agencies`, `City & Municipal`, `Barangay Halls`, `Pop-Up & Releases`, `Banks & ATMs`, `Groceries & Food`, and `Transport Hubs`.
- **Manual sync & relative clocks**: Live refresh via `GET /api/snapshot` and 30-second client-side timestamp updates.
- **Outbound directions**: Direct Google Maps search/coordinate link per place without loading map tiles.
- **Files**: `src/pages/index.astro`, `src/pages/board.astro`, `src/pages/saved.astro`, `src/pages/status.astro`, `src/domain/landing.ts`, `src/domain/saved-places.ts`, `src/pages/api/nearby.ts`, `src/components/CrowdQBoard.tsx`, `src/components/SavedPlacesView.tsx`, `src/components/BottomDock.tsx`, `src/components/useSavedPlaces.ts`, `src/components/analytics.ts`, `src/components/visual-cues.tsx`, `src/domain/geo.ts`, `src/domain/osm-catalog.ts`, `src/domain/bataan-osm-pois.json`, `src/components/client-utils.ts`

### 2. Inline 2-Tap Queue Reporting

- **Inline report shelf**: Opens directly beneath any board row or on a place detail page without modal interruption.
- **Queue status levels**: `short` (Under 20m), `moderate` (20–60m), `long` (Over 1h), `cutoff` (Reached daily limit), and `closed` (Office or branch closed).
- **Schedule-aware cold-start cues**: When no live report exists in the last 90 minutes, `evaluatePlaceSchedule` (`src/domain/schedule.ts`) derives a Philippine Time (`UTC+8`) schedule assessment (`Open 24/7`, `Typically Open`, `Usually Busy`, `Noon Break`, `Closing Soon`, `Likely Closed`, or `Holiday Closed` on Philippine public holidays) rendered with distinct color-coded `ScheduleStatusPill` badges so every card is immediately useful with zero live reports.
- **Operational advisories (blockers)**: Multi-select tags for `staff_out`, `back_afternoon`, `system_offline`, `no_stock`, and `lunch_break`.
- **Field notes**: Optional 140-character crowd tip.
- **Files**: `src/components/InlineReportShelf.tsx`, `src/pages/api/report.ts`, `src/domain/types.ts`, `src/domain/schedule.ts`

### 3. Community Place & Pop-Up Creation

- **Add Place modal**: Allows citizens to add missing clinics, barangay halls, government offices, or temporary pop-up releases (name, municipality, category, optional comma-separated service tags, landmark/address, and optional initial queue report).
- **Duplicate detection & recovery**: Normalizes place names (collapsing acronyms and removing stop words) to detect duplicates and offers a one-click jump to update the existing listing.
- **Community verification**: New places start as unverified (`Community-added`) and automatically verify once corroborated by at least 2 distinct devices and 2 distinct subnets.
- **Files**: `src/components/AddPlaceModal.tsx`, `src/pages/api/place.ts`, `src/domain/consensus.ts`

### 4. Place Detail & Sharing

- **Dedicated place pages**: Server-rendered `/place/:slug` pages with live status, active advisories, inline reporting, derived Peak Hours area line graph (`PeakHoursCard`), location metadata (address, typical hours, usual peak window, helpful reminders), and a 90-minute recent crowd reports timeline; resolves both active board places and unpromoted OpenStreetMap catalog slugs seamlessly.
- **Peak hours area line graph & quiet-time fallback**: Strictly derives hourly and day-of-week queue patterns in Philippine Time (`UTC+8`) from recorded past reports over a 30-day window without guessing or interpolating missing hours; displays interactive contiguous-segment SVG area line graphs on `/place/:slug` (with `All days` and `Sun`–`Sat` tabs, current-hour reference marker, and explicit `"No peak hours data available yet"` / `"No data available yet for this hour"` states) plus compact sparkline strips (`PeakHoursSparkline`) on quiet `/board` cards when past data exists.
- **Native & clipboard sharing**: Uses Web Share API with clipboard copy fallback for Messenger/Facebook sharing.
- **SEO, Open Graph & structured data**: Dynamic status-aware `<title>`, normalized `<link rel="canonical">`, `robots` and geo metadata (`PH-BAN`), `1200x630` Open Graph (`og:image`, `og:locale`) and `summary_large_image` Twitter Cards, dynamic `/robots.txt` and `/sitemap.xml`, plus Schema.org JSON-LD (`MedicalClinic`, `Event`, `GovernmentOffice`, `BankOrCreditUnion`, `LocalBusiness`, or `BusStation` with `GeoCoordinates` and `BreadcrumbList`).
- **Files**: `src/pages/place/[slug].astro`, `src/components/PlaceDetailView.tsx`, `src/components/PeakHoursChart.tsx`, `src/domain/peak-hours.ts`, `src/layouts/BaseLayout.astro`, `src/domain/metadata.ts`, `src/pages/robots.txt.ts`, `src/pages/sitemap.xml.ts`

## Domain Engine & Guardrails

### 5. Consensus & Recency Aggregation

- **90-minute active window**: Reports expire automatically after 90 minutes (`ACTIVE_WINDOW_MS`), falling back to `no_recent` (`Quiet`).
- **Recency-weighted scoring**: Effective report weight decays linearly from `1.0` to `0.2` over 90 minutes, with higher-severity tie-breaking.
- **Disputed status detection**: Flags `Mixed reports` when at least 3 active reports exist and a polarized status (2+ severity steps away) reaches at least 60% of the winner's score.
- **Blocker aggregation**: Surfaces operational blockers with combined weight `>= 0.2`, sorted by weight.
- **Curated Bataan seed directory & OSM nearby index**: 33 pre-seeded Bataan locations with coordinates, service tags, hours, and peak windows, paired with a 472-place offline-synced OpenStreetMap Bataan catalog (`npm run sync:osm` via `scripts/sync-osm-bataan.mjs`) that dynamically promotes establishments into the active board on first queue report.
- **30-day historical peak hours aggregation**: Computes per-place `PeakHoursProfile` from up to 30 days of recorded reports (`HISTORY_WINDOW_MS`) in Philippine Time (`UTC+8`), respecting anti-abuse report weights and exposing current day-of-week / time-of-day fallback insights (`day_and_hour`, `all_days_hour`, or `none`) without fabricating missing slots.
- **Files**: `src/domain/consensus.ts`, `src/domain/peak-hours.ts`, `src/domain/bataan-seed.ts`, `src/domain/osm-catalog.ts`, `src/domain/bataan-osm-pois.json`, `src/domain/types.ts`

### 6. Zero-PII Anti-Abuse & Rate Limiting

- **Daily-salted identity hashing**: Derives non-reversible SHA-256 `deviceHash` and `subnetHash` (IPv4 `/24`, IPv6 `/48`, IPv4-mapped IPv6) rotated daily using `CROWDQ_HASH_SALT` and a pseudonymous client token (`localStorage`). Raw IPs are never stored.
- **Per-device cooldown**: Enforces a 30-minute cooldown per device per place (`429` with `retryAfterSeconds`).
- **CGNAT subnet burst down-weighting**: Preserves multi-user reporting on shared mobile networks while decaying weight (floor `0.25`) after 3+ reports from the same subnet within 10 minutes.
- **Agent report weight cap**: Caps MCP-submitted reports at `0.75` consensus weight.
- **Daily place creation & OSM promotion caps**: Limits community place creation to 2 per device and 5 per subnet per UTC day, and caps dynamic activation of unpromoted OpenStreetMap places to 5 per device and 15 per subnet per UTC day.
- **Payload limits**: Enforces 4 KB maximum JSON body size and strict Zod schema validation on write endpoints.
- **Files**: `src/domain/anti-abuse.ts`, `src/pages/api/report.ts`, `src/pages/api/place.ts`, `src/pages/api/mcp.ts`

## AI, AEO & Machine-Readable Interfaces

### 7. MCP Server & AEO Discovery

- **MCP Streamable HTTP endpoint (`POST /api/mcp`, `GET /api/mcp`)**: JSON-RPC 2.0 server supporting `initialize`, `tools/list`, and `tools/call` with three tools:
  - `search_queues`: Keyword, municipality, category, optional `includeNearby` OSM catalog search, and optional `lat`/`lng` proximity search.
  - `get_place_status`: Full live status, advisories, recent reports, 30-day derived peak hours insight, hours, and directions for a place slug.
  - `report_queue_status`: Rate-limited queue submission with `0.75` agent weight cap.
- **Discovery manifest (`GET /.well-known/mcp.json`)**: Advertises MCP transport, available tools, guardrails, and AEO links.
- **Plain-text LLM indexes (`GET /llms.txt`, `GET /llms-full.txt`)**: Live summary and complete Bataan directory formatted for AI crawlers and assistants.
- **Files**: `src/domain/mcp-handler.ts`, `src/pages/api/mcp.ts`, `src/pages/.well-known/mcp.json.ts`, `src/pages/llms.txt.ts`, `src/pages/llms-full.txt.ts`

## Storage, PWA & Operations

### 8. Multi-Tier Persistence & Edge Caching

- **Primary database**: Neon Serverless PostgreSQL (`NETLIFY_DATABASE_URL` or `DATABASE_URL`) with automatic `places` and `reports` schema initialization.
- **Snapshot caching**: Netlify Blobs caches `BoardSnapshot` for up to 60 seconds with per-report 90-minute freshness validation (`isCachedSnapshotValid`), paired with CDN `Cache-Control: public, s-maxage=30, stale-while-revalidate=120`.
- **Fallback storage**: Falls back gracefully to Netlify Blobs state storage, local `.crowdq-local-store.json` (or temp file in serverless), and in-memory state when Postgres is not configured.
- **Files**: `src/domain/store.ts`, `src/pages/api/snapshot.ts`

### 9. PWA, Styling & Verification

- **PWA shell, favicons & social preview**: Installable web manifest (`public/manifest.webmanifest`) with separate standard and maskable `192x192`/`512x512` PNG icons and app shortcuts, full favicon suite (`public/favicon.ico`, `public/favicon-16x16.png`, `public/favicon-32x32.png`, `public/apple-touch-icon.png`, `public/icon.svg`), editorial `1200x630` Open Graph image (`public/og-image.png`), and same-origin network-first service worker (`public/sw.js`) caching shell assets while bypassing `/api/*`.
- **Google Analytics 4 (GA4)**: Optional `PUBLIC_GA_MEASUREMENT_ID` (`G-*` validated via `resolveGaMeasurementId`) loaded in `BaseLayout.astro` with `anonymize_ip: true` for DAU/MAU/realtime pageview tracking and key product events (`queue_report_submitted`, `place_saved`, `place_unsaved`, `place_added`, `place_shared`) via `src/components/analytics.ts`.
- **Design system**: Warm organic stone canvas (`#F3F2EC`), generously rounded white cards (`24px`), warm-sand active pills (`#E7E5D9`), lime active highlights (`#B8F338`), floating bottom pill navigation dock, Awwwards editorial landing typography, shared visual cue registry (`src/components/visual-cues.tsx`), and accessible focus states.
- **Formal verification & CI**: Property-based (`fast-check`) and contract tests via Vitest covering anti-abuse, consensus, peak hours derivation & zero-fabrication invariants, geo/MCP invariants, saved-places persistence & live resolution invariants, schedule & PH holiday invariants, PWA/favicon/SEO/OG metadata contracts, feature-map drift, zero code comments, and minimal Markdown documentation guardrails; enforced in Netlify builds and GitHub Actions CI (`npm run verify && npm run build`).
- **Files**: `public/manifest.webmanifest`, `public/sw.js`, `public/icon.svg`, `public/logo-mark.svg`, `public/explainer.mp4`, `public/explainer-poster.jpg`, `public/favicon.ico`, `public/favicon-16x16.png`, `public/favicon-32x32.png`, `public/apple-touch-icon.png`, `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-192.png`, `public/icon-maskable-512.png`, `public/og-image.png`, `Design.md`, `src/styles/global.css`, `src/verification/formal.test.ts`, `src/verification/peak-hours.test.ts`, `src/verification/geo-mcp.test.ts`, `src/verification/osm-nearby.test.ts`, `src/verification/saved-places.test.ts`, `src/verification/schedule.test.ts`, `src/verification/landing-brand.test.ts`, `src/verification/pwa-seo.test.ts`, `src/verification/feature-map.test.ts`, `astro.config.mjs`, `netlify.toml`, `.github/workflows/ci.yml`, `vitest.config.ts`

## Route & Endpoint Index

| Route                   | Method        | Purpose                                   | File                                |
| ----------------------- | ------------- | ----------------------------------------- | ----------------------------------- |
| `/`                     | `GET`         | Marketing landing page & live preview     | `src/pages/index.astro`             |
| `/board`                | `GET`         | Main Bataan live queue board              | `src/pages/board.astro`             |
| `/saved`                | `GET`         | Dedicated saved / favorite places view    | `src/pages/saved.astro`             |
| `/status`               | `GET`         | System-wide queue posture & coverage      | `src/pages/status.astro`            |
| `/place/:slug`          | `GET`         | Individual place live status & timeline   | `src/pages/place/[slug].astro`      |
| `/api/snapshot`         | `GET`         | Full live `BoardSnapshot` JSON            | `src/pages/api/snapshot.ts`         |
| `/api/nearby`           | `GET`         | Cached Bataan OpenStreetMap POI catalog   | `src/pages/api/nearby.ts`           |
| `/api/report`           | `POST`        | Submit a queue status report              | `src/pages/api/report.ts`           |
| `/api/place`            | `POST`        | Create a community place or pop-up        | `src/pages/api/place.ts`            |
| `/api/mcp`              | `GET`, `POST` | MCP metadata & JSON-RPC 2.0 tool handler  | `src/pages/api/mcp.ts`              |
| `/.well-known/mcp.json` | `GET`         | MCP & AEO discovery manifest              | `src/pages/.well-known/mcp.json.ts` |
| `/llms.txt`             | `GET`         | Concise AI index of currently live queues | `src/pages/llms.txt.ts`             |
| `/llms-full.txt`        | `GET`         | Complete plain-text Bataan directory      | `src/pages/llms-full.txt.ts`        |
| `/robots.txt`           | `GET`         | Crawler directives and sitemap pointer    | `src/pages/robots.txt.ts`           |
| `/sitemap.xml`          | `GET`         | Dynamic XML sitemap of all routes/places  | `src/pages/sitemap.xml.ts`          |
