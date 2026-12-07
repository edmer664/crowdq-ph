# CrowdQ PH Design Identity: Minimalist Civic Ledger

## Visual Direction

Restrained, razor-sharp editorial ledger and live civic departure board. Zero decorative cards-inside-cards, zero pill soup, zero modals for core reporting. The interface recedes so Bataan residents can check a line or post an update in seconds under bright outdoor sunlight.

## Color Tokens

- Canvas: `#F8F7F4` (Warm Paper)
- Surface Elevated: `#FFFFFF` (Used strictly for active inline composer, inputs, and dialogs)
- Surface Hover: `#F1EFEA`
- Hairline Divider: `#E2DFD7`
- Strong Border: `#C5C1B7`
- Primary Ink: `#111315`
- Secondary Ink: `#4B5563`
- Muted Ink: `#57606A`
- Primary Action Accent: `#0F766E` (Civic Teal — reserved strictly for primary buttons, active selections, and focus rings)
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
