---
name: "FeistTech Demographic Atlas"
description: "An editorial, dark-mode cartographic and data-storytelling design system for exploring population history, catastrophic shocks, and demographic change."
---

## Overview

FeistTech Demographic Atlas is a serious, spacious, dark-mode editorial interface built around an interactive globe, a historical timeline, and structured infographic blurps. It pairs authoritative serif display typography with crisp humanist sans-serif body copy and tabular monospace figures so complex demographic arguments read with clarity and restraint.

## Colors

The palette preserves the atlas's deep obsidian-slate ground (`#11131B`) and soft lavender-violet accent (`#C7ADF0`), expanded into tonal surface layers and accessible foreground pairs. Data-visualization hues distinguish event categories without neon glow or decorative gradients.

- **Primary & Surface:** Deep slate surfaces step outward from `#0C0E16` (map/globe stage) through `#11131B` (page ground) to `#1D1F28` and `#282A32` (infographic cards and controls), paired with `#E1E1ED` and `#CBC4D0` ink.
- **Category Data Hues:** Mode-agnostic muted pastels (`cat-famine`, `cat-disease`, `cat-displacement`, `cat-conflict`, `cat-overview`) encode event types on the globe, timeline, and comparative bars, always paired with a text label.

```yaml
colors:
  cat-famine: "#F3C781"
  cat-disease: "#8EC6A8"
  cat-displacement: "#DBA4E0"
  cat-conflict: "#F28E99"
  cat-overview: "#9BB8E8"
  light:
    primary: "#6A538F"
    on-primary: "#FFFFFF"
    primary-container: "#C7ADF0"
    on-primary-container: "#543E78"
    secondary: "#645A73"
    on-secondary: "#FFFFFF"
    secondary-container: "#EBDDFC"
    on-secondary-container: "#6A607A"
    tertiary: "#65600F"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#C3BC63"
    on-tertiary-container: "#4F4B00"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF8FF"
    on-background: "#191B23"
    surface: "#FAF8FF"
    surface-dim: "#D9D9E5"
    surface-bright: "#FAF8FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F3F3FF"
    surface-container: "#EDEDF9"
    surface-container-high: "#E7E7F3"
    surface-container-highest: "#E1E1ED"
    on-surface: "#191B23"
    surface-variant: "#E8E0EC"
    on-surface-variant: "#4A454F"
    outline: "#7B7580"
    outline-variant: "#CBC4D0"
    inverse-surface: "#2E3039"
    inverse-on-surface: "#F0F0FC"
    inverse-primary: "#D5BBFF"
  dark:
    primary: "#E0CBFF"
    on-primary: "#3A245D"
    primary-container: "#C7ADF0"
    on-primary-container: "#543E78"
    secondary: "#CFC1DF"
    on-secondary: "#352C43"
    secondary-container: "#4C425B"
    on-secondary-container: "#BDB0CD"
    tertiary: "#DFD87C"
    on-tertiary: "#353200"
    tertiary-container: "#C3BC63"
    on-tertiary-container: "#4F4B00"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#11131B"
    on-background: "#E1E1ED"
    surface: "#11131B"
    surface-dim: "#11131B"
    surface-bright: "#373942"
    surface-container-lowest: "#0C0E16"
    surface-container-low: "#191B23"
    surface-container: "#1D1F28"
    surface-container-high: "#282A32"
    surface-container-highest: "#33343D"
    on-surface: "#E1E1ED"
    surface-variant: "#4A454F"
    on-surface-variant: "#CBC4D0"
    outline: "#958E9A"
    outline-variant: "#4A454F"
    inverse-surface: "#E1E1ED"
    inverse-on-surface: "#2E3039"
    inverse-primary: "#6A538F"
```

## Typography

**Crimson Pro** brings editorial gravity to display questions and historical event titles. **Commissioner** handles narrative prose, infographic blurb explanations, and UI controls with high x-height legibility. **Source Code Pro** renders years, population counts, uncertainty ranges, and source citations with `tabular-nums` precision.

```yaml
typography:
  display-lg:
    fontFamily: "Crimson Pro"
    fontSize: 52px
    fontWeight: 600
    lineHeight: 56px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Crimson Pro"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Crimson Pro"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.4px
  headline-lg-mobile:
    fontFamily: "Crimson Pro"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Crimson Pro"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Commissioner"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Code Pro"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.8px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  mono-lg:
    fontFamily: "Source Code Pro"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
```

## Layout & Spacing

The layout uses a **Fluid Editorial Grid** on mobile (`390px`, single-column narrative flow with sticky compact controls) and a **12-Column Max-Width Container** (`1360px`) on desktop, with generous vertical breathing room between the four narrative chapters: *The Long View*, *The Shocks*, *The Comparison*, and *The Present Question*. An 8px base rhythm (`4px` half-step) governs all gutters and padding.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 64px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface stepping** (`#0C0E16` → `#11131B` → `#191B23` → `#1D1F28` → `#282A32`) paired with subtle `1px` `outline-variant` hairlines (`#4A454F`) rather than heavy drop shadows. No blur or glassmorphism is used on cards or panels so typography and data bars stay crisp.

## Shapes

Quiet, architectural geometry: `8px` for interactive controls and inputs, `12px` for infographic blurb cards and chart frames, `16px` for major narrative panels, and `9999px` for filter pills and timeline markers.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is fluid, calm, and purposeful—supporting smooth globe rotation, timeline scrubbing, and chapter transitions without distracting bounce. Only `transform`, `opacity`, and color properties animate, and `prefers-reduced-motion` disables transitions.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 320ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-exit:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Measured, transparent, evidence-grounded, and humane. Never sensationalist; never dismissive of moral or historical weight.
- **Capitalisation:** Sentence case for headings, buttons, and filter labels; uppercase tracked `label-sm` only for concise metadata eyebrows (e.g., `1994 · AFRICA · GENOCIDE`).
- **Infographic blurb structure:** Every event or comparison blurb presents three parts in order: **Claim** (what happened), **Scale** (the documented estimate + uncertainty/definition), and **Why it matters** (how it fits the demographic argument), followed by a direct source link.
- **Numbers:** Use `tabular-nums`, explicit estimate ranges, and clear definitions (e.g., distinguishing *excess deaths*, *direct killings*, *census shortfalls*, and *induced abortions*).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
