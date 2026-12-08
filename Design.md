# CrowdQ PH Brand & Design Guidelines: Minimalist Civic Ledger

## Brand Identity & Positioning

- **Brand Archetype**: The Civic Departure Board — calm, factual, street-level truth from neighbors already in line.
- **Core Promise**: Check the line and service status before you leave home. Update the board in two taps with no account required.
- **Civic Independence**: CrowdQ PH is an independent community utility for Bataan and the Philippines. It must never resemble an official LGU or `gov.ph` seal, crest, or government-endorsed portal.
- **Voice & Copy**: Plain, direct English paired naturally with everyday Philippine civic terms (`RHU`, `Bataeño Pass`, `barangay clearance`, `anti-rabies`, `cut-off`, `ayuda`). Zero marketing hype, zero SaaS jargon, zero bureaucratic stiffness.

## Visual Direction

Restrained, razor-sharp editorial ledger and live civic departure board. Zero decorative cards-inside-cards, zero pill soup, zero modals for core reporting. The interface recedes so Bataan residents can check a line or post an update in seconds under bright outdoor sunlight.

## Logo System: The Counter-Stub Q

The CrowdQ PH brand mark is a 1-bit architectural monogram (**Counter-Stub Q**) built on a `128x128` grid (`public/icon.svg`, `public/logo-mark.svg`):

- **Concept**: A heavy `270°` open geometric `C`-ring (representing *Crowd* and the bowl of *Q*) paired with a detached solid square counter-stub flush in the lower-right optical corner (evoking both the tail of *Q* and a resident stepping up to the counter with a queue number).
- **Exact Geometry (`viewBox="0 0 128 128"`)**:
  - **App Icon Container**: Solid Civic Teal (`#0F766E`) squircle (`rx="28"`). Never a circular seal.
  - **Optical Safe Box**: Mark strictly contained within `x: 26..102`, `y: 26..102` (`76x76` centered, `26`-unit margin on all four sides). Zero protrusion outside the optical box.
  - **Open `C`-Ring**: Center `(64, 64)`, radius `29`, uniform stroke weight `18` (`stroke-linecap="butt"`), sweeping `270°` from 6 o'clock `(64, 93)` clockwise to 3 o'clock `(93, 64)`.
  - **Counter-Stub**: Solid `22x22` block (`x="80" y="80" rx="3"`), flush with the ring's outer right (`102`) and outer bottom (`102`), separated from both ring terminals by an exact `16`-unit negative-space channel.
- **Color Variants**:
  - **Primary App Icon (`public/icon.svg`)**: `#FFFFFF` mark on `#0F766E` squircle (`5.47:1` WCAG AA contrast).
  - **Monochrome Light (`public/logo-mark.svg`)**: `#111315` ink mark on `#F8F7F4` or `#FFFFFF` (`17.4:1` contrast).
  - **Monochrome Dark**: `#FFFFFF` mark on `#111315`.
- **Wordmark Lockup**:
  - `CrowdQ`: `Plus Jakarta Sans`, weight `800`, tracking `-0.025em`, color `#111315`.
  - `PH`: `Plus Jakarta Sans`, weight `600`, tracking `+0.02em`, size `0.85em`, matched baseline, color `#57606A` (Muted Ink), unboxed (no pill badge, no border, no `/` or `//` delimiter).
  - Spacing: `28x28px` squircle mark + `10px` gap + `CrowdQ PH`.

## Non-Negotiable Brand Guardrails (Adversarial Review Lock)

1. **Zero Semantic Colors in Brand Marks**: Never use Short green (`#166534` / `#86EFAC`), Moderate amber (`#B45309` / `#F59E0B`), or Long red (`#B91C1C`) inside any logo, wordmark, or favicon. Brand marks stay strictly 2-color (`#FFFFFF` / `#0F766E` or `#111315`).
2. **No Protruding Q-Tails**: The Q tail must never extend past the `76x76` optical box (eliminates magnifying-glass / Search icon collision).
3. **16px Pixel-Budget Floor**: On a `128x128` viewBox, no stroke under `16` SVG units and no negative-space gap under `12` SVG units.
4. **No Circular Seal Lockups**: Never place the mark inside a circular badge, crest, wreath, or flag-colored frame.
5. **No Decorative Dots or Notification Badges**: Never add floating colored dots to the brand mark.
6. **Tracking & Delimiter Discipline**: Never tighten tracking below `-0.025em`. Never place `PH` in a pill or separate it with `/` or `//`.

## Color Tokens

- Canvas: `#F8F7F4` (Warm Paper)
- Surface Elevated: `#FFFFFF` (Used strictly for active inline composer, inputs, dialogs, and focal preview panels)
- Surface Hover: `#F1EFEA`
- Hairline Divider: `#E2DFD7`
- Strong Border: `#C5C1B7`
- Primary Ink: `#111315`
- Secondary Ink: `#4B5563`
- Muted Ink: `#57606A`
- Primary Action Accent: `#0F766E` (Civic Teal — reserved strictly for the brand app-icon tile, primary buttons, active selections, and focus rings)
- Primary Action Hover: `#115E59`

## Semantic Queue Signal Tokens

- Short: Signal `#166534`, Subtle Tint `#DCFCE7`
- Moderate: Signal `#B45309`, Subtle Tint `#FEF3C7`
- Long: Signal `#B91C1C`, Subtle Tint `#FEE2E2`
- Cut-off / Unavailable: Signal `#334155`, Subtle Tint `#E2E8F0`
- Quiet (No Recent Reports): Signal `#475569`, Subtle Tint `#F1F5F9`

## Typography

- Single Sans Family: `Plus Jakarta Sans`, -apple-system, BlinkMacSystemFont, sans-serif
- Tabular Numerals: `font-variant-numeric: tabular-nums` on all distances, timestamps, and counts
- Tight restrained scale (`1.15x` steps), tracking floor `-0.025em`

## Interaction & Surface Rules

- Hairline-divided rows (`1px solid #E2DFD7`) on the paper canvas — no card boxes wrapping every row
- Inline 2-tap reporting shelf directly beneath any row (no modal interruption)
- Universal intent search across place names, towns, and service tags + optional client-side GPS proximity and saved town anchor
- Outbound Google Maps directions link per location (zero heavy map tiles)
- Browser surfaces themed (`::selection`, `caret-color`, crisp `:focus-visible` outline)
- Permanent rule: No hero brows (eyebrow headers) and no `//` delimiters anywhere
