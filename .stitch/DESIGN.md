---
name: Carried Match Review Terminal
colors:
  background: '#0c0f14'
  surface: '#12171f'
  surface-raised: '#181e27'
  border: '#3b4350'
  foreground: '#e7e9ee'
  muted: '#9299a6'
  carried: '#34d399'
  got-carried: '#38bdf8'
  dragged: '#fbbf24'
  costed: '#fb7185'
  draw: '#a78bfa'
typography:
  display:
    fontFamily: Instrument Serif
    fontSize: 64px
    fontWeight: '400'
    lineHeight: 64px
    letterSpacing: '0'
  headline:
    fontFamily: Instrument Serif
    fontSize: 32px
    fontWeight: '400'
    lineHeight: 36px
    letterSpacing: '0'
  body:
    fontFamily: Instrument Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: '0'
  label:
    fontFamily: Instrument Sans
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.08em
  stat:
    fontFamily: Instrument Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: '0'
rounded:
  sm: 0px
  DEFAULT: 0px
  md: 0px
  lg: 0px
  xl: 0px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin-mobile: 16px
  margin-desktop: 40px
---

# Design System: Carried Match Review Terminal

## 1. Visual Theme & Atmosphere

Carried is a focused VALORANT performance review terminal for players who want a blunt answer about their own impact. It should feel closer to a post-match analysis desk than a generic analytics dashboard: dark, crisp, information-dense, and emotionally direct. The interface is motivational because it makes improvement legible, not because it adds celebratory decoration.

The system uses hard rectangular geometry, visible structure, and a restrained grid background. Color carries meaning only: emerald means carried or positive trajectory, sky means got carried or information, amber means dragged down or caution, rose means costed or negative trajectory, and violet means a draw. REUI components must inherit this language rather than their default rounded SaaS appearance.

## 2. Color Palette & Roles

### Primary Foundation

- **Night Canvas `#0c0f14`**: page background.
- **Review Surface `#12171f`**: cards, tables, and analysis groups.
- **Raised Surface `#181e27`**: hover, selected rows, and nested data panels.
- **Structural Border `#3b4350`**: component outlines and dividers.

### Accent & Interactive

- **Carry Emerald `#34d399`**: primary action, carried verdicts, gains.
- **Assisted Sky `#38bdf8`**: links, focus, got-carried verdicts.
- **Dragged Amber `#fbbf24`**: caution and dragged-down verdicts.
- **Cost Rose `#fb7185`**: errors, losses, and costed verdicts.
- **Draw Violet `#a78bfa`**: draws only.

### Typography & Text Hierarchy

- **Primary Ink `#e7e9ee`**: headings and key values.
- **Muted Ink `#9299a6`**: supporting copy and labels.
- Reduced opacity is acceptable for hierarchy, but essential text must maintain WCAG AA contrast.

### Functional States

Every status includes a text label alongside color. Focus uses sky with a visible two-pixel ring. Disabled controls reduce contrast but remain readable. Error messages state the corrective action.

## 3. Typography Rules

### Hierarchy & Weights

Instrument Serif is limited to the product title, major verdicts, and projected-rank moments. Instrument Sans owns all controls, labels, tables, metrics, and explanatory copy. Data uses tabular numerals. Section labels are compact uppercase sans; letter spacing is structural, never decorative body styling.

### Spacing Principles

Headings use balanced wrapping and body copy uses pretty wrapping. Display text keeps zero letter spacing and a tight line height. Data labels sit 4-8px from their values; explanatory text begins at least 12px below a data group.

## 4. Component Stylings

### Buttons

Use the REUI Button primitive. Minimum height is 44px. Primary buttons use Carry Emerald with dark text; secondary buttons use a structural outline. Press feedback scales to 0.96 with a 150ms interruptible transition. Icon buttons require accessible names.

### Cards & Review Surfaces

Use REUI Card primitives with 0px radius, a one-pixel structural ring, and minimal dark-mode depth. Cards group one coherent question; avoid nested cards. Header, content, and footer slots provide consistent spacing.

### Badges & Verdicts

Use REUI Badge for verdicts, match results, RR availability, and scope. Badges are rectangular, never pill-shaped, and pair color with explicit text.

### Inputs & Forms

Use REUI Input, Label, Select, and Button. Inputs are 48-56px high with explicit labels, visible focus rings, `name`, autocomplete behavior, and examples ending in an ellipsis.

### Charts & Progress

Use REUI Chart wrappers backed by Recharts for the distribution and RR timeline. Tooltips use REUI chart tooltip primitives. Use REUI Progress for analysis progress and proportional win/loss bars. Charts communicate exact values through labels or accessible summaries, not color alone.

### Tables & Match Lists

Use REUI Table for desktop scoreboards and match history. Preserve route-capable links, compact row density, tabular numerals, and responsive mobile summaries. Large histories use `content-visibility: auto` until virtualization is warranted.

## 5. Layout Principles

### Grid & Structure

The maximum main width is 1152px. The first viewport contains the product identity, analysis scope, and Riot ID form. Result sections flow in decision order: identity, verdict distribution, win/loss explanation, projected rank, RR trajectory, match history, costed matches.

### Whitespace Strategy

Use a 4px base grid with 16px component gaps and 24-32px section spacing. Dense lists may use 8px gaps. Mobile edges use 16px; desktop hero and major cards use 32-40px internal padding.

### Alignment & Visual Balance

Labels and values align left by default. Center alignment is reserved for loading, empty, and singular verdict states. The right side of the hero may preview the four metrics, but it remains secondary to the Riot ID workflow.

### Responsive Behavior & Touch

The form stacks below 640px. Tables become compact summary rows where full columns cannot fit. No text may overlap or force horizontal page scrolling. Touch targets are at least 44px and hover-only movement is gated to fine pointers.

## 6. Design System Notes for Stitch Generation

### Language to Use

Use phrases such as "competitive match review terminal," "sharp rectangular data surfaces," "restrained tactical color," "editorial verdict typography," and "dense but calm VALORANT analysis."

### Color References

Reserve emerald, sky, amber, rose, and violet for their defined match meanings. Do not create a one-hue dark-blue dashboard. Keep the neutral foundation near `#0c0f14` and `#12171f`.

### Component Prompts

- Build a square REUI stat card showing a verdict label, a large tabular percentage, game count, and a thin semantic color rail.
- Build a compact REUI match-history table with map, agent, verdict badge, score, ACS/KAST, RR change, and a route link per row.
- Build a REUI chart card for RR trajectory with a restrained grid, semantic positive/negative line color, exact tooltip values, and gap-status badge.

### Incremental Iteration

Start with tokens and primitives, then migrate one workflow at a time. Preserve domain copy and data order. After each screen, verify keyboard focus, 375px mobile width, 1440px desktop width, reduced motion, and dark native controls.
