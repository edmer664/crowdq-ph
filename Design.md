# CrowdQ PH Brand & Design Guidelines: Soft Minimalist Civic Utility

## Brand Identity & Positioning

- **Brand Archetype**: The Civic Departure Board — calm, factual, street-level truth from neighbors already in line.
- **Core Promise**: Check the line and service status before you leave home. Update the board in two taps with no account required.
- **Civic Independence**: CrowdQ PH is an independent community utility for Bataan and the Philippines. It must never resemble an official LGU or `gov.ph` seal, crest, or government-endorsed portal.
- **Voice & Copy**: Plain, direct English paired naturally with everyday Philippine civic terms (`RHU`, `Bataeño Pass`, `barangay clearance`, `anti-rabies`, `cut-off`, `ayuda`). Zero marketing hype, zero SaaS jargon, zero bureaucratic stiffness.

## Visual Direction

Soft, modern, compact minimalist UI built on standard UI/UX patterns. Calm mist canvas (`#F7F8FA`) paired with crisp white surface cards (`#FFFFFF`) and ultra-subtle hairline borders (`1px solid #E5E7EB`). Zero harsh black dividers, zero gradients, zero blurred drop shadows, zero glassmorphism. Fast visual identification through category icon tiles, soft-tinted semantic status pills with 3-bar wait meters, and icon-backed operational advisory chips.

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
  - **Monochrome Light (`public/logo-mark.svg`)**: `#111315` ink mark on `#F7F8FA` or `#FFFFFF` (`17.4:1` contrast).
  - **Monochrome Dark**: `#FFFFFF` mark on `#111315`.
- **Wordmark Lockup**:
  - `CrowdQ`: `Plus Jakarta Sans`, weight `800`, tracking `-0.025em`, color `#18181B`.
  - `PH`: `Plus Jakarta Sans`, weight `600`, tracking `+0.02em`, size `0.85em`, matched baseline, color `#71717A` (Muted Ink), unboxed (no pill badge, no border, no `/` or `//` delimiter).
  - Spacing: `28x28px` squircle mark + `10px` gap + `CrowdQ PH`.

## Non-Negotiable Brand Guardrails (Adversarial Review Lock)

1. **Zero Semantic Colors in Brand Marks**: Never use Short green (`#166534` / `#86EFAC`), Moderate amber (`#B45309` / `#F59E0B`), or Long red (`#B91C1C`) inside any logo, wordmark, or favicon. Brand marks stay strictly 2-color (`#FFFFFF` / `#0F766E` or `#111315`).
2. **No Protruding Q-Tails**: The Q tail must never extend past the `76x76` optical box (eliminates magnifying-glass / Search icon collision).
3. **16px Pixel-Budget Floor**: On a `128x128` viewBox, no stroke under `16` SVG units and no negative-space gap under `12` SVG units.
4. **No Circular Seal Lockups**: Never place the mark inside a circular badge, crest, wreath, or flag-colored frame.
5. **No Decorative Dots or Notification Badges**: Never add floating colored dots to the brand mark.
6. **Tracking & Delimiter Discipline**: Never tighten tracking below `-0.025em`. Never place `PH` in a pill or separate it with `/` or `//`.

## Color Tokens

- Canvas: `#F7F8FA` (Soft Mist)
- Surface Card / Input: `#FFFFFF`
- Surface Subtle: `#F1F5F9`
- Surface Hover: `#F4F6F9`
- Hairline Border: `#E5E7EB`
- Subtle Row Divider: `#EEF0F4`
- Hover Border: `#CBD5E1`
- Primary Ink: `#18181B`
- Secondary Ink: `#52525B`
- Muted Ink: `#71717A`
- Primary Action Accent: `#0F766E` (Civic Teal)
- Primary Action Hover: `#0D625B`
- Primary Accent Soft: `#F0FDFA` with `#99F6E4` border

## Semantic Queue Signal Tokens

- Short: Text `#15803D`, Pill Fill `#ECFDF5`, Border `#BBF7D0` (1/3 wait meter)
- Moderate: Text `#B45309`, Pill Fill `#FFFBEB`, Border `#FDE68A` (2/3 wait meter)
- Long: Text `#BE123C`, Pill Fill `#FFF1F2`, Border `#FECDD3` (3/3 wait meter)
- Cut-off / Unavailable: Text `#475569`, Pill Fill `#F1F5F9`, Border `#CBD5E1`
- Quiet (No Recent Reports): Text `#64748B`, Pill Fill `#F8FAFC`, Border `#E2E8F0`
- Disputed (Mixed Reports): Text `#C2410C`, Pill Fill `#FFF7ED`, Border `#FED7AA`

## Visual Cue System

- **Category Icon Tiles (`src/components/visual-cues.tsx`)**: Every place category renders a calm neutral icon tile (`#F1F5F9` surface, `#52525B` icon) using distinct vector glyphs (`HeartPulse`, `Landmark`, `Building2`, `Users`, `Megaphone`, `CreditCard`, `ShoppingBag`, `Bus`) so color stays reserved exclusively for semantic queue signals and the Civic Teal primary accent.
- **Status Pills & 3-Bar Wait Meter**: Every queue status renders a pill badge combining a semantic icon, concise label, and a 3-bar fill meter (`1` for Short, `2` for Moderate, `3` for Long).
- **Operational Advisory Chips**: Every blocker displays a dedicated icon (`UserX`, `Clock`, `WifiOff`, `PackageX`, `UtensilsCrossed`) in a compact pill chip.

## Typography & Spacing

- Single Sans Family: `Plus Jakarta Sans`, -apple-system, BlinkMacSystemFont, sans-serif
- Tabular Numerals: `font-variant-numeric: tabular-nums` on all distances, timestamps, and counts
- Tracking floor: `-0.025em`
- Border Radius Scale: `--radius-sm: 6px`, `--radius-md: 10px`, `--radius-lg: 14px`, `--radius-full: 9999px`

## Standard UI/UX & Accessibility Rules

- Sticky `56px` navigation header with `1px solid #E5E7EB` hairline and skip-to-content link
- Flat editorial landing sections and hairline-divided metadata panels — zero nested cards, zero hero-metric boxes, and zero repetitive icon-plus-text card grids
- Underline category tabs on `/board` with unboxed search/filter controls above grouped white list cards (`14px` radius, `#EEF0F4` row dividers)
- Inline 2-tap reporting shelf directly beneath any row with icon-backed status tiles and advisory toggles
- Universal intent search with clear (`X`) button, optional status filter chips, client-side GPS proximity, and saved town anchor
- Outbound Google Maps directions link per location (zero heavy map tiles)
- Browser surfaces themed (`::selection`, `caret-color`, crisp `:focus-visible` outline)
- Permanent rule: No hero brows (eyebrow headers) and no `//` delimiters anywhere
