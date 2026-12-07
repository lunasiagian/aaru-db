# AaruDB — Task List & Roadmap

Living tracker for active features, planned enhancements, hotfixes, and recently shipped work.

---

## In Progress
- *(No active tasks — pick from Up Next below.)*

---

## Up Next (Planned)
- [ ] **Contingency Prefarm Tier:** Tag secondary/branch targets (e.g., co-featured signature weapon if lost on Weapon Banner 50/50) so they fill flex resin days without starving guaranteed `#1` Day-1 character mats.
- [ ] **7.3 Artifact Set Vectors (`data/set_vectors.json`):** Add `Epochal Advent` (`15049`) and `Empyrean Sojourn` (`15050`) scoring profiles to Build Science once final 7.3 multipliers lock.
- [ ] **HUD Polish Pass (from Dec 4 Critique — `26/40`):**
  - [ ] Fix orphaned `.proto-nav-btn` → `.proto-nav-item` CSS selector in `prototype.css` so top nav tabs match the sharp `0px` Archival Binder bar.
  - [ ] Coalesce rapid consecutive Resin Dispatch clicks (`Condense` ×3) into a debounced wallet write + 6-second `Undo` toast preserving `resinUpdatedAt`.
  - [ ] Preserve keyboard focus and `<details>` open state across `renderTodayView()` re-renders + add `.p-resin-dispatch` to `animateTodayEntrance()` (`js/motion.js`).
  - [ ] Tighten above-the-fold vertical spacing on Today (fold redundant `Today` H1).

---

## Hotfixes & Known Issues
- [ ] **Mobile Web-App (`css/mobile-ios.css` / `js/mobile-ios-app.js`):** Mirror the new Resin Dispatch strip, F2P wish defaults, and unified Today Farming Schedule onto the mobile iOS layout.
- [ ] **Login Rate Limiting:** Add brute-force protection / retry backoff on Apps Script login attempts (tracked from `js/changelog.js`).
- [ ] **C3/C5 Talent +3 Parser Edge Cases:** Support Normal Attack `+3` constellations (e.g. Skirk, Neuvillette) alongside Skill/Burst `+3`.

---

## Recently Shipped
- [x] **2026-12-07:** Upgraded **Weapon Rankings** with **F2P Baseline (`100%`) relative bars**, an explicit assumptions footer, `Sacrificial Jade` off-field passive penalty on On-Field Carry, and `Reliquary of Truth` Dendro/Lunar-Bloom team gating.
- [x] **2026-12-06:** Fixed 5 systemic weapon-ranking root causes (`Angelos' Heptades` typo + `context-engine.js` signature sync, `build_weapons_index.py` passive tag extraction for `party_buff`/`er_battery`/`elem_dmg`/`crit_buff`, `has_hp_fluctuation` Fontaine fix, `baseAtk90` scaling + `def_scale`/`hp_scale` gating + `atk_buff`/`crit_buff` scoring in `rankWeaponsByVector()`) and locked them behind permanent blind audit `tests/weapon-ranking-audit.test.js` (0 off-scaler leaks across all 127 characters).
- [x] **2026-12-06:** Shipped **Multi-Phase Pull Queue** (`calcPullQueueWaterfall` + Wish & Pity modal queue UI across `7.3 P1`, `7.3 P2`, and `7.4+`, `Day 1` / `Last Day` timing, `+5` monthly Paimon's Bargains Fates, live Welkin What-If simulator, Pull-Order Guardrail, and co-featured weapon contingency tags) + created living `TASKS.md` and `CHANGELOG.md`.
- [x] **2026-12-06 (`3c0c73f`):** Fixed Lunaris artifact fallback (`artifactlist.json` + `setIcon`), synced 7.3 sets (`Epochal Advent`, `Empyrean Sojourn`) into `live-snapshot.json`, updated `7.3 Phase 2` to `Varka + Nicole`, replaced duplicate Today domain block with `Resin Slack & Launch Prep`, unified `Today's Farming Schedule`, and fixed `Frozen Citadel` dedupe bug.
- [x] **2026-12-04 (`7d2abb0`):** Rebuilt **Wish & Pity Breakdown** as a fluid `820px` 3-zone archival modal with `C0`/`C0R1`/`C2R1`/`R1` goal selector, calibrated soft/hard pity rulers, conservative F2P defaults, Fate Point banner-reset warning, focus trap, and `Escape` dirty-state guard.
- [x] **2026-12-04 (`670055e`):** Hotfixed white native `<button>` background on `Wish Stash` (`.p-res-cell-btn`) and floored fractional Hero's Wit total display.
- [x] **2026-12-04 (`f39271e`):** Distilled & polished Today (`HUD`) with 4-cycle Genshin `Domain Schedule` tabs (`Mon/Thu` · `Tue/Fri` · `Wed/Sat` · `Sun`), top-4 bottlenecks toggle, collapsible completed reminders, `Lv.80 / Max` dual-bar legend, `Vault ›` link on Hero's Wit, and `Escape` focus clear.
- [x] **2026-12-03 (`c1037d0`):** Shipped **Calibrated Resin Dispatch** ruler strip (`0–200` live 8-min regen ticker, `0–5` Condensed pips, Fragile Resin stamp, `-20`/`-40`/`Condense`/`-1 Cond`/`Edit`), `Acquaint Fates` input, `hydrateQueueMaterials` `state.activeView` bug fix, optimistic rollback + `Retry` toasts, and compacted `DESIGN.md`.
