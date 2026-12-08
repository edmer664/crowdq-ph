# CrowdQ PH Brand & Design Guidelines: Warm Organic Utility & Editorial Landing

## Brand Identity & Positioning

- **Brand Archetype**: The Civic Departure Board — calm, factual, street-level truth from neighbors already in line.
- **Core Promise**: Check the line and service status before you leave home. Update the board in two taps with no account required.
- **Civic Independence**: CrowdQ PH is an independent community utility for Bataan and the Philippines. It must never resemble an official LGU or `gov.ph` seal, crest, or government-endorsed portal.
- **Voice & Copy**: Plain, direct English paired naturally with everyday Philippine civic terms (`RHU`, `Bataeño Pass`, `barangay clearance`, `anti-rabies`, `cut-off`, `ayuda`). Zero marketing hype, zero SaaS jargon, zero bureaucratic stiffness.

## Visual Direction

Two cohesive modes sharing one warm organic palette:

- **Landing Page (`/`)**: Awwwards-inspired editorial architecture with monumental display typography, direct hero search and errand shortcuts, live Bataan Queue Monitor preview frame, combined principles and signal legend, a legend-backed Bataan-first-to-Philippines rollout roadmap, and hover-illuminated full-width category index rows.
- **Main App (`/board`, `/place/:slug`)**: Soft warm-stone canvas (`#F3F2EC`) with pure white generously rounded cards (`24px` radius), warm sand active pill tabs (`#E7E5D9`), interactive horizontal pill-bar Queue Monitor summary, circular icon chrome, and a floating white bottom pill navigation dock with vibrant lime (`#B8F338`) active highlight.

## Logo System: The Counter-Stub Q

The CrowdQ PH brand mark is a 1-bit architectural monogram (**Counter-Stub Q**) built on a `128x128` grid (`public/icon.svg`, `public/logo-mark.svg`):

- **Concept**: A heavy `270°` open geometric `C`-ring (representing _Crowd_ and the bowl of _Q_) paired with a detached solid square counter-stub flush in the lower-right optical corner (evoking both the tail of _Q_ and a resident stepping up to the counter with a queue number).
- **Exact Geometry (`viewBox="0 0 128 128"`)**:
  - **App Icon Container**: Solid Civic Teal (`#0F766E`) squircle (`rx="28"`). Never a circular seal.
  - **Optical Safe Box**: Mark strictly contained within `x: 26..102`, `y: 26..102` (`76x76` centered, `26`-unit margin on all four sides). Zero protrusion outside the optical box.
  - **Open `C`-Ring**: Center `(64, 64)`, radius `29`, uniform stroke weight `18` (`stroke-linecap="butt"`), sweeping `270°` from 6 o'clock `(64, 93)` clockwise to 3 o'clock `(93, 64)`.
  - **Counter-Stub**: Solid `22x22` block (`x="80" y="80" rx="3"`), flush with the ring's outer right (`102`) and outer bottom (`102`), separated from both ring terminals by an exact `16`-unit negative-space channel.
- **Color Variants**:
  - **Primary App Icon (`public/icon.svg`)**: `#FFFFFF` mark on `#0F766E` squircle (`5.47:1` WCAG AA contrast).
  - **Monochrome Light (`public/logo-mark.svg`)**: `#111315` ink mark on `#F3F2EC` or `#FFFFFF` (`17.4:1` contrast).
  - **Monochrome Dark**: `#FFFFFF` mark on `#111315`.
- **Wordmark Lockup**:
  - `CrowdQ`: `Plus Jakarta Sans`, weight `800`, tracking `-0.025em`, color `#181816`.
  - `PH`: `Plus Jakarta Sans`, weight `600`, tracking `+0.02em`, size `0.85em`, matched baseline, color `#7C7A71` (Muted Ink), unboxed (no pill badge, no border, no `/` or `//` delimiter).
  - Spacing: `28x28px` squircle mark + `10px` gap + `CrowdQ PH`.

## Non-Negotiable Brand Guardrails (Adversarial Review Lock)

1. **Zero Semantic Colors in Brand Marks**: Never use Short green (`#166534` / `#86EFAC`), Moderate amber (`#B45309` / `#F59E0B`), or Long red (`#B91C1C`) inside any logo, wordmark, or favicon. Brand marks stay strictly 2-color (`#FFFFFF` / `#0F766E` or `#111315`).
2. **No Protruding Q-Tails**: The Q tail must never extend past the `76x76` optical box (eliminates magnifying-glass / Search icon collision).
3. **16px Pixel-Budget Floor**: On a `128x128` viewBox, no stroke under `16` SVG units and no negative-space gap under `12` SVG units.
4. **No Circular Seal Lockups**: Never place the mark inside a circular badge, crest, wreath, or flag-colored frame.
5. **No Decorative Dots or Notification Badges**: Never add floating colored dots to the brand mark.
6. **Tracking & Delimiter Discipline**: Never tighten tracking below `-0.025em`. Never place `PH` in a pill or separate it with `/` or `//`.

## Color Tokens

- Canvas: `#F3F2EC` (Warm Stone)
- Surface Card / Pill Dock: `#FFFFFF`
- Surface Sand (Active Tabs / Recessed Tracks): `#E7E5D9`
- Surface Subtle: `#ECEAE0`
- Hairline Border: `#E2E0D5`
- Subtle Card Border: `#EEECE3`
- Primary Ink: `#181816`
- Secondary Ink: `#57564F`
- Muted Ink: `#7C7A71`
- Active Lime Highlight (Bottom Dock / Live Bar / CTA Badge): `#B8F338` with `#181816` ink
- Brand Icon Accent: `#0F766E` (Civic Teal)

## Semantic Queue Signal Tokens

- Short: Text `#15803D`, Pill Fill `#E7F8EC`, Border `#BBF0CA` (1/3 wait meter)
- Moderate: Text `#A16207`, Pill Fill `#FEF6D8`, Border `#F8E296` (2/3 wait meter)
- Long: Text `#BE123C`, Pill Fill `#FDECEF`, Border `#F9CBD4` (3/3 wait meter)
- Cut-off / Unavailable: Text `#475569`, Pill Fill `#ECEEF2`, Border `#D2D7E0`
- Quiet (No Recent Reports): Text `#6B6A63`, Pill Fill `#F1F0EA`, Border `#E0DED4`
- Disputed (Mixed Reports): Text `#C2410C`, Pill Fill `#FFF2E6`, Border `#FCD5B4`

## Visual Cue System

- **Category Icon Avatars (`src/components/visual-cues.tsx`)**: Circular warm-stone icon avatars (`HeartPulse`, `Landmark`, `Building2`, `Users`, `Megaphone`, `CreditCard`, `ShoppingBag`, `Bus`) keeping color reserved for semantic queue signals and active lime navigation.
- **Status Pills & 3-Bar Wait Meter**: Every queue status renders a pill badge combining a semantic icon, concise label, and a 3-bar fill meter (`1` for Short, `2` for Moderate, `3` for Long).
- **Operational Advisory Chips**: Every blocker displays a dedicated icon (`UserX`, `Clock`, `WifiOff`, `PackageX`, `UtensilsCrossed`) in a compact pill chip.

## Typography & Spacing

- Single Sans Family: `Plus Jakarta Sans`, -apple-system, BlinkMacSystemFont, sans-serif
- Tabular Numerals: `font-variant-numeric: tabular-nums` on all distances, timestamps, and counts
- Tracking floor: `-0.025em`
- Border Radius Scale: `--radius-sm: 10px`, `--radius-md: 16px`, `--radius-lg: 24px`, `--radius-full: 9999px`

## Interaction & Accessibility Rules

- Floating bottom pill navigation dock on `/board` and `/place/:slug` with lime active circle and clear `aria-label`s
- Individual white rounded place cards (`24px` radius) with inline 2-tap reporting shelf directly beneath each card
- Zero gradients, zero `box-shadow`, zero `backdrop-filter`, zero hero brows, and zero `//` delimiters anywhere
