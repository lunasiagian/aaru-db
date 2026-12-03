---
name: AaruDB
description: Aaru Archival Reel — Obsidian Slate memory-storage workspace fusing typography movie posters, commemorative transit ticket stubs, hairline specimen ledgers, ALL-CAPS Nanum Myeongjo headers, Albert Sans body copy, and Barlow Condensed tabular stamps.
colors:
  bg-canvas: "#060812"
  bg-surface: "#0C1120"
  bg-surface-2: "#121A2F"
  bg-hover: "#1A2440"
  border-gold: "rgba(212, 175, 55, 0.16)"
  border-gold-strong: "rgba(212, 175, 55, 0.34)"
  accent-cyan: "#5EEAD4"
  accent-cyan-hover: "#86F4E2"
  accent-ink: "#071316"
  accent-gold: "#D4AF37"
  semantic-mint: "#34D399"
  semantic-coral: "#F87171"
  semantic-amber: "#FBBF24"
  semantic-purple: "#A78BFA"
  text-primary: "#F0F3FA"
  text-secondary: "#B2BED6"
  text-muted: "#7E8BA8"
  el-pyro: "#F87171"
  el-hydro: "#38BDF8"
  el-electro: "#C084FC"
  el-cryo: "#67E8F9"
  el-anemo: "#34D399"
  el-geo: "#FBBF24"
  el-dendro: "#84CC16"
  nat-nodkrai: "#7DD3FC"
typography:
  display:
    fontFamily: "'Nanum Myeongjo', Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "0.06em"
  headline:
    fontFamily: "'Albert Sans', system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "'Albert Sans', system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "'Albert Sans', system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0em"
  mono:
    fontFamily: "'Barlow Condensed', 'Albert Sans', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.03em"
    fontFeature: "'tnum' 1"
rounded:
  plate: "2px"
  ticket: "3px"
  sm: "8px"
  md: "12px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "20px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.accent-cyan}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
  button-outline:
    backgroundColor: "{colors.bg-surface-2}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
  panel-surface:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.ticket}"
    padding: "16px 20px"
  specimen-plate:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.plate}"
    padding: "12px 14px"
  badge-pill:
    backgroundColor: "{colors.bg-surface-2}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.plate}"
    padding: "2px 7px"
---

# Design System: AaruDB

<!-- impeccable:design-map -->
Name: AaruDB
Colors: primary: accent-cyan #5EEAD4; secondary: accent-gold #D4AF37; neutral: bg-canvas #060812; accent: border-gold rgba(212, 175, 55, 0.16); primary: accent-cyan-hover #86F4E2 (+20 more in the sidecar)
Fonts: Nanum Myeongjo (display); Albert Sans (headline, body, label); Barlow Condensed (mono)
Spacing: xs 4px, sm 8px, md 14px, lg 20px, xl 28px
Radius: plate 2px, ticket 3px, sm 8px, md 12px, pill 999px
North Star: "Aaru — The Archival Reel"
Rules:
- The Hairline-Only Rule. Structural borders stay at `1px solid var(--p-border)` (or `2px` top-edge rarity/element/nation bar); never use thick (`> 1px`) colored left or right accent stripes on cards or alert banners.
Don't:
- Don't nest bordered cards inside bordered cards or add `> 1px` colored left/right accent stripes.
- Don't put flavor text inside ticket stubs or dense prose walls inside HUD strategy panels.
- Don't break live data pipelines (`GOOD v3` import, Apps Script sync, Dimbreath/Lunaris/Yatta catalog hydration, or `verify_upgrade.mjs`).
Do:
- Do keep every numerical stat, countdown, stamp, and serial in `Barlow Condensed` (`600`) with `tabular-nums`—never default to generic tech monospace.
- Do preserve authentic Genshin Impact terminology (`Domains`, `Blossom of Wealth`, `Fragile Resin`, `Talents`, `Ascension`).
- Do use pure visual print cues (zigzag seams, transit stamps, barcodes, tick-mark rulers, metro dot-lines) instead of explanatory paragraphs.
Map: js/motion.js
Full: .impeccable/design-full.md (read a section when you need its detail)
