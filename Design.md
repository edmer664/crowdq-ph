# CrowdQ PH Design Identity: Civic Transit Board

## Visual Direction

High-legibility public transit departure board and live service pulse utility built for outdoor daylight readability on mobile phones across Bataan and the Philippines.

## Color Tokens

- Canvas: `#F7F6F2` (Warm Paper)
- Surface: `#FFFFFF` (Crisp White)
- Subtle Surface: `#EFECE6` (Warm Stone Tint)
- Border: `#E4E2DC` (1px crisp hairline)
- Strong Border: `#C9C5BC`
- Primary Ink: `#14191F` (Deep Slate)
- Secondary Ink: `#525C68`
- Muted Ink: `#57606A`
- Brand Primary: `#0F766E` (Civic Teal)
- Brand Primary Hover: `#115E59`
- Brand Soft Surface: `#CCFBF1`

## Semantic Queue Status Tokens

- Short / Fast: Ink `#166534`, Surface `#DCFCE7`, Border `#86EFAC`
- Moderate: Ink `#B45309`, Surface `#FEF3C7`, Border `#FCD34D`
- Long / Heavy: Ink `#B91C1C`, Surface `#FEE2E2`, Border `#FCA5A5`
- Cut-off / Closed / Unavailable: Ink `#334155`, Surface `#E2E8F0`, Border `#CBD5E1`
- No Recent Reports: Ink `#475569`, Surface `#F1F5F9`, Border `#E2E8F0`
- Disputed Warning: Ink `#9A3412`, Surface `#FFEDD5`, Border `#FDBA74`

## Typography

- Primary UI & Headings: `Plus Jakarta Sans`, system-ui, sans-serif
- Live Timestamps, Counts & Data: `IBM Plex Mono`, ui-monospace, monospace with `font-variant-numeric: tabular-nums`

## Layout & Interaction Rules

- Mobile-first single-column transit board (`max-width: 760px` centered)
- Compact status rows showing 4 to 5 locations per mobile viewport
- No gradients, no glassmorphism, no purple/indigo accents, no blurred ambient drop shadows
- Crisp `1px` borders, `12px` card radius, `10px` control radius, `9999px` status pills
- One-handed sticky bottom action button for 2-tap status reporting
- Plain, accessible English and familiar Philippine civic terms
- Permanent rule: No hero brows (eyebrow headers) and no `//` delimiters anywhere
