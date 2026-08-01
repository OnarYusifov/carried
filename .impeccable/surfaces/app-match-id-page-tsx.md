---
version: 1
slug: "app-match-id-page-tsx"
primary_target: "app/match/[id]/page.tsx"
related_targets: ["app/contribute/page.tsx","components/ReplayContribution.tsx","components/ui/button.tsx","components/ui/card.tsx","components/ui/dialog.tsx","components/ui/tabs.tsx","components/ui/table.tsx"]
---

# Match report and replay contribution

Mode: **Operate**. The player should understand the match result, compare every player, inspect one player at a time, and know which values are trusted or still unavailable.

## Approved direction

The approved visual is `.impeccable/mocks/stats-dashboard-report.png` (composition 3), recorded in its JSON sidecar. It establishes a Leetify/SCOPE-like match report while preserving Carried's dark product identity. Replay is a secondary data-source action, never the page's main subject.

## Composition commitments

| Approved ingredient | Implementation |
| --- | --- |
| Compact Carried navigation | Semantic header and links |
| Map, result, score, mode, date | Semantic match header using trusted API values |
| Horizontal stat-domain navigation | shadcn/Radix tabs with overflow on small screens |
| Selected-player ledger | Semantic HTML, progress primitives, actual match values |
| Full two-team scoreboard | shadcn table with selectable rows |
| Data coverage/provenance | Text-labeled status row with badges |
| Exact-match replay action | shadcn dialog and shared multipart uploader |
| Public bulk contribution | Separate `/contribute` route with file/folder inputs |

Agent artwork is intentionally represented by a restrained initials mark until approved Riot-compatible image assets are available. No imagery is fabricated. Replay-only metric categories show explicit gated empty states until those facts are approved.

## Responsive behavior

The two-column report collapses to a single flow below desktop width. Stat tabs scroll horizontally; scoreboard tables remain horizontally scrollable and preserve all columns. Upload actions remain keyboard-accessible and state changes are announced in text.
