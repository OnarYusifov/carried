---
name: Carried
description: Evidence-led VALORANT match reports that turn trusted match data into clear improvement direction.
colors:
  field: "#0c0f14"
  surface: "#12171f"
  elevated: "#181e27"
  text: "#e7e9ee"
  text-muted: "#9299a6"
  border: "#3b4350"
  action: "#34d399"
  evidence: "#38bdf8"
  caution: "#fbbf24"
  cost: "#fb7185"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 6vw, 4.5rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4vw, 3rem)"
    fontWeight: 900
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.06em"
rounded:
  control: "10px"
  surface: "12px"
  legacy-panel: "20px"
  report: "24px"
spacing:
  compact: "8px"
  control: "12px"
  content: "16px"
  surface: "24px"
  section: "40px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.field}"
    rounded: "{rounded.control}"
    padding: "12px 24px"
    height: "44px"
  button-secondary:
    backgroundColor: "#222a35"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
    height: "44px"
  input:
    backgroundColor: "rgba(0, 0, 0, 0.25)"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
    height: "48px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.surface}"
    padding: "24px"
---

# Design System: Carried

## Overview

**Creative North Star: "The Tactical Ledger"**

Carried feels like a calm analyst has organized a complicated match into a trustworthy debrief. The interface is dark, compact, and evidence-led: conclusions are visible quickly, but every conclusion sits near its source, coverage, or limitation. It should help players decide what to inspect and improve without sounding judgmental or pretending that unfinished analysis is available.

The brand lives in disciplined hierarchy rather than decoration. Solid report surfaces, precise alignment, tabular numbers, and restrained semantic color make dense match information approachable. Replay contribution supports the product by expanding evidence; it never becomes a separate visual world or displaces the player-improvement destination.

**Key Characteristics:**

- Dark tactical field with solid, low-glare report surfaces.
- Calm coaching voice: precise evidence followed by a useful next action.
- One Geist family, with regular display type for the home statement and heavy report headings for conclusions.
- Semantic color is sparse, text-labelled, and tied to evidence or state.
- Repeated data uses rows, ledgers, and timelines; cards group tasks instead of scaffolding every item.

## Colors

The palette uses a near-black field, cool graphite surfaces, and four restrained signals: action green, evidence sky, caution amber, and cost rose.

### Primary

- **Action Green** (`action`): the primary call to action, successful retention, and confirmed positive state. It is not a decorative brand wash.

### Secondary

- **Evidence Sky** (`evidence`): active navigation, focus, links to evidence, and information supplied by a trusted source.

### Tertiary

- **Caution Amber** (`caution`): partial coverage, waiting, quarantine, and unreleased roadmap state.
- **Cost Rose** (`cost`): destructive actions, failures, and negative match outcomes. It never becomes the default page accent.

### Neutral

- **Tactical Field** (`field`): the fixed application background.
- **Report Surface** (`surface`): the default task and report container.
- **Raised Surface** (`elevated`): dialogs, menus, and temporary layers.
- **Result Text** (`text`): primary conclusions and readable body copy.
- **Supporting Text** (`text-muted`): secondary context that must still satisfy normal-text contrast at compact sizes.
- **Ledger Border** (`border`): the single structural edge used to separate controls and dense rows.

**The Evidence Has a Label Rule.** Color never carries status alone; every signal has text or an accessible name.

**The Rare Accent Rule.** Green and sky guide action and evidence. They do not tint whole sections merely to add visual interest.

## Typography

**Display Font:** Geist (with system sans-serif fallback)

**Body Font:** Geist (with system sans-serif fallback)

**Label/Number Font:** Geist with tabular numerals

**Character:** Direct, contemporary, and calm. Weight and scale create authority; tracked uppercase is reserved for compact labels, stat names, and status context.

### Hierarchy

- **Display** (400, fluid 40–72px, 1 line-height): the homepage’s single product statement.
- **Headline** (900, fluid 32–48px, 1.05 line-height): page conclusions and major report titles.
- **Title** (600–800, 18–24px, 1.2 line-height): task panels and report sections.
- **Body** (400, 16px, 1.5 line-height): guidance and explanations, limited to about 70 characters per line.
- **Compact body** (400–600, 14px, 1.45 line-height): table and task detail; it uses `text-muted`, never low-opacity white.
- **Label** (600–900, 12px, 0.06em tracking): short metadata and stat names only.

**The Compact Contrast Rule.** Text at 12–14px must use a named foreground token with sufficient contrast; arbitrary white opacity below 55% is not a text style.

## Layout

Carried uses a compact vertical ledger: immediate result or action first, supporting evidence second, provenance and limitations last. The general content container is 72rem; persistent profile content may remain 64rem, while match reports may expand to 90rem when the scoreboard and selected-player ledger need to coexist.

The spacing rhythm is 8, 12, 16, 24, and 40px. One surface owns one task. Desktop may place related evidence side by side, but mobile returns to a single reading order without horizontal table dependency. Controls remain at least 44px high, inputs 48px, and page gutters are 16px on small screens and 28px from the medium breakpoint.

**The Result Before Provenance Rule.** Players see what happened and what to do next before implementation details, coverage matrices, or roadmap disclosures.

## Elevation & Depth

Carried is flat by default. Depth comes from tonal separation and one structural border; shadows are reserved for temporary overlays such as dialogs and menus. Exportable reports avoid backdrop blur and decorative glass effects.

**The One Edge Rule.** A surface uses either its tonal boundary or one subtle border. Nested rings, borders, and shadows are not stacked to simulate importance.

## Shapes

Controls use compact 10px corners, report surfaces use 12px, and incumbent profile panels may retain 20px until that surface is deliberately revisited. Fully rounded pills are reserved for badges, compact state labels, and progress—not ordinary containers or buttons.

## Components

The maintained primitive layer is shadcn/ui on Base UI/Radix behavior, restyled through Carried tokens. Routes compose shared primitives rather than rebuilding focus, keyboard, dialog, select, or tab behavior locally.

### Buttons

- **Shape:** compact rounded controls (10px) with a minimum 44px target.
- **Primary:** Action Green with dark text; one dominant action per task panel.
- **Secondary:** cool graphite with Result Text; used for safe alternatives and account navigation.
- **Hover / Focus:** restrained tonal shift, visible Evidence Sky focus ring, and a short 150ms state transition. Press feedback may scale to 96%; reduced-motion removes transform feedback.

### Cards / Containers

- **Corner Style:** report surface radius (12px).
- **Background:** Report Surface on Tactical Field.
- **Shadow Strategy:** none at rest.
- **Border:** one low-contrast ledger edge where the background alone is insufficient.
- **Internal Padding:** 16px compact, 24px standard, 40px only for a deliberate hero.

### Inputs / Fields

- **Style:** dark inset field, 10px radius, 48px height, explicit label above.
- **Focus:** Ledger Border shifts to Evidence Sky with a visible outer ring.
- **Error / Disabled:** error text explains recovery; disabled controls remain legible and expose their reason in nearby text when necessary.

### Navigation

The product mark reads **Carried**. Primary routes use 44px targets and a text-labelled active state; icons support rather than replace labels. Mobile navigation may condense secondary wording but never hides the current destination.

### Evidence Ledger

Repeated facts use aligned rows with tabular values, a named source, and explicit coverage or availability. `Carried / Got Carried / Costed / Neutral` is a compact verdict within the ledger, never a substitute for evidence.

### Contribution Task

File and folder selection, selected-file state, numeric progress, failure recovery, and the final retained status share one task panel. Anonymous upload is primary; account creation is offered only after successful retention to claim ownership and future progress.

## Do's and Don'ts

### Do:

- **Do** use Carried consistently in navigation, metadata, account surfaces, and reports.
- **Do** keep Henrik-backed facts authoritative until a replay domain is approved.
- **Do** pair conclusions with source, coverage, eligibility, or a plain-language limitation.
- **Do** make loading, empty, failure, quarantine, locked, and successful states useful and recoverable.
- **Do** use rows, timelines, and ledgers for repeated evidence.

### Don't:

- **Don't** call the product Coachless or borrow xPetu’s Coachless identity; it is a separate League of Legends product.
- **Don't** present parser acceptance, retained files, or roadmap items as completed analysis.
- **Don't** publish heuristic coaching, win-probability, accuracy, or throughput claims without approved evidence.
- **Don't** use gradient text, emoji icons, decorative glass blur, nested card grids, or internal agent codenames.
- **Don't** let compact copy fall below the documented contrast floor.
