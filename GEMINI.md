# CrowdQ PH Project Instructions

## Feature Map Maintenance Rule (Mandatory)

`FEATURE_MAP.md` is the living source of truth for all user-facing features, routes, API endpoints, MCP tools, domain rules, storage tiers, and infrastructure capabilities in CrowdQ PH.

Whenever you make changes to this application, you MUST update `FEATURE_MAP.md` in the same change before completing the task:

1. **Added capabilities**: Document any new page, UI component, user flow, API route, MCP tool, domain rule, anti-abuse guardrail, or storage/PWA capability in the appropriate section and update the **Route & Endpoint Index** table if routes changed.
2. **Modified capabilities**: Update descriptions, thresholds, limits, schemas, or file references when existing behavior changes (for example, cooldown windows, consensus weights, seed counts, or filter behavior).
3. **Removed or renamed files/features**: Remove stale entries and update any renamed file paths so `FEATURE_MAP.md` never drifts from the codebase.
4. **Verification**: Run `npm run verify` to confirm the feature map sync tests (`src/verification/feature-map.test.ts`) and all formal verification suites pass before finishing.

## No Code Comments & Minimal Documentation Rule (Mandatory)

- **No Code Comments**: Do not write inline (`//`), block (`/* ... */`), JSDoc, HTML (`<!-- ... -->`), or JSX comments anywhere in source files (`src/`). Write clear, self-documenting code with expressive names and small focused functions instead.
- **No Unnecessary Documentation**: Do not create or expand Markdown documentation files (`.md`) unless explicitly requested by the user. Only `Design.md`, `FEATURE_MAP.md`, and `GEMINI.md` are permitted in the repository by default.
- **Executable Proofs Over Prose**: Never substitute comments, TODOs, or written prose "proofs" in documentation for actual working implementation or executable verification. All correctness claims and invariants MUST be implemented in code and verified with runnable tests in `src/verification/`.

## Design & Verification Alignment

- Follow `Design.md` for all visual tokens, typography, and interaction patterns.
- Never use hero brows (eyebrow headers) or `//` visual delimiters anywhere in UI copy or documentation.
- Run `npm run verify` and `npm run build` after code changes to ensure formal verification and Astro/TypeScript checks pass.
