---
name: VALORANT Reports beta (working label)
description: Dark, evidence-forward VALORANT player histories and match reports; final brand undecided.
colors:
  field: "#0c0f14"
  text: "#e7e9ee"
  panel: "rgba(255, 255, 255, 0.045)"
  panel-border: "rgba(255, 255, 255, 0.10)"
  carried: "#34d399"
  history: "#38bdf8"
  caution: "#fbbf24"
  cost: "#fb7185"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 6vw, 3.75rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "6px"
  surface: "12px"
  legacy-panel: "20px"
  report: "24px"
spacing:
  tight: "8px"
  control: "12px"
  surface: "24px"
  section: "40px"
components:
  card:
    backgroundColor: "#191c26"
    textColor: "{colors.text}"
    rounded: "{rounded.surface}"
    padding: "20px"
  button-primary:
    backgroundColor: "{colors.history}"
    textColor: "{colors.field}"
    rounded: "{rounded.control}"
    padding: "12px 24px"
  input:
    backgroundColor: "rgba(0, 0, 0, 0.30)"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
---

# Design System: VALORANT Reports beta

## Overview

The working-title product uses a dark, compact match-report system. Information is grouped by evidence and task, with high-contrast results, quieter supporting copy, and semantic green, sky, amber, and rose states. The persistent PUUID profile remains the canonical consumer summary; match pages expand into a dense, stats-first report. Replay contribution is presented as provenance, not as a separate product world.

**Key Characteristics:**

- Dark field with restrained solid report surfaces and faint legacy profile panels.
- Geist throughout, with an incumbent editorial serif only where the beta profile already uses it; results use heavy sans-serif headings and compact supporting labels.
- Color communicates named match or processing states and is always paired with text.
- Dense data becomes rows and timelines; cards group a task but do not become the page scaffold.

## Colors

- **Field** (`#0c0f14`): the base page background beneath the beta mesh.
- **Result text** (`#e7e9ee`): primary text.
- **Panel** (`rgba(255,255,255,0.045)`): low-contrast grouping surface.
- **Panel border** (`rgba(255,255,255,0.10)`): single depth boundary.
- **Carried green** (`#34d399`): success and retained states.
- **History sky** (`#38bdf8`): active work and navigation.
- **Caution amber** (`#fbbf24`): waiting, partial, and quarantine states.
- **Cost rose** (`#fb7185`): failure and destructive states.

Color never acts alone. Every dot, bar, badge, and status includes a readable label.

## Typography

Geist is the display and body face. The beta home hero may retain its incumbent editorial face. Headings use weight and scale; labels may use restrained uppercase tracking for compact table context. Body copy stays within roughly 70 characters per line. Tabular numbers are enabled for file sizes, dates, queue progress, and counts.

## Layout

The profile content container remains 64rem wide. Match reports may expand to 90rem so the selected-player ledger and ten-player scoreboard can coexist without sacrificing scanability. Pages move from an immediately legible result into evidence and provenance. Mobile layouts collapse to one column; match tabs scroll horizontally, while desktop scoreboard rows transform into compact player cards rather than forcing a wide data table into a narrow viewport.

## Elevation & Depth

Depth comes from tonal separation and one subtle border, not layered borders and shadows. Existing panels do not use backdrop blur because it harms exported reports.

## Shapes

New controls use 6px corners and report surfaces use 12px. Existing profile panels retain their 20px incumbent shape, while export canvases may use 24px. Pills are reserved for small badges and compact states.

## Components

shadcn/ui with the beta branch's `base-nova` / Base UI foundation is the maintained primitive layer for new dashboards, forms, cards, alerts, progress, badges, and tables. Its semantic component APIs are restyled with Carried tokens; generated defaults do not override the incumbent palette or geometry.

- Buttons name the action, show visible focus, and expose disabled/loading text.
- Inputs use a dark inset field, a quiet border, and a sky focus ring.
- Cards group one task or proof set; timelines and tables carry repeated data.
- Status badges pair an icon or dot with explicit state text.
- Progress shows both a bar and a numeric or stage label.
- Match tabs partition domains without implying that gated categories contain data.
- Scoreboard rows select the subject of the adjacent player ledger.
- Replay dialogs retain raw source and pending match context in plain language. They never imply that point 1 has already verified replay identity.

## Do's and Don'ts

### Do:

- **Do** keep Henrik-backed match analysis visually and functionally authoritative until replay domains are approved.
- **Do** use rows, timelines, and evidence links for repeated or sequential information.
- **Do** show empty, loading, failure, quarantine, and locked states in plain language.

### Don't:

- **Don't** use internal agent codenames in any user-visible label.
- **Don't** use gradient text, emoji icons, decorative glass blur, or nested card grids in new surfaces.
- **Don't** display parser acceptance as analysis readiness.
