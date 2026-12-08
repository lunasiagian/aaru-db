# Changelog

Engineering and release log for **AaruDB**. *(Curated in-app player release notes also live in `js/changelog.js`.)*

---

## [2026-12-08] — Resin & Wallet Persistence Race Fix
### Fixed
- **Serialized Wallet Save Queue & SWR Race Guard (`js/prototype-app.js`):** Replaced render-scoped `resinSaveInFlight`/`moraSaveInFlight` flags with a module-level serialized `enqueueWalletSave()` queue, live `SAVING…` badge on Resin Dispatch while Apps Script writes are in flight, `beforeunload` warning during pending saves, and a startup SWR guard preventing slow `getSheet` responses from overwriting newer local Resin/Mora edits.

---

## [2026-12-07] — Weapon Rankings F2P Baseline, Passive Gating & Condensed Resin 60 Hotfix
### Added & Fixed
- **Condensed Resin Cost Hotfix (`js/prototype-app.js`, `js/ui-hud.js`):** Updated Condensed Resin crafting cost from `40` → `60` Original Resin (`CONDENSED_COST = 60`), updated button disable thresholds, tooltips, and Launch-Eve 5-Condensed callout (`300` Condensed / `~460–500` Day-1 Resin).
- **F2P Baseline (`100%`) Relative Index (`js/science/context-engine.js`, `js/prototype-app.js`, `prototype.css`):** Anchors every character's Weapon Rankings to their top accessible F2P/4★ weapon (`100%`), renders horizontal relative bars + `%` readouts and a highlighted `F2P Baseline` row, and adds an assumptions footer (`Role · Set · Mode`).
- **Context-Aware Passive Gating:** Penalizes `Sacrificial Jade` when `isOnField` is true (`Off-field passive (>10s breaks)`), and discounts `Reliquary of Truth` when neither the character nor their saved team includes Dendro (`Half passive (no Lunar-Bloom)`).

---

## [2026-12-06] — Multi-Phase Pull Queue, 7.3 Data Sync & Today Resin Slack
### Added
- **Multi-Phase Pull Queue (`js/calculations.js`, `js/prototype-app.js`, `prototype.css`):** Added `calcPullQueueWaterfall()` and an ordered Pull Queue inside Wish & Pity Breakdown supporting any permutation of Characters (`C0`–`C6`) and Weapons (`R1`–`R5`) across `7.3 P1`, `7.3 P2`, `7.4 P1`, and `7.4 P2`—with `Day 1` / `Last Day` timing toggle, automatic `+5` monthly Paimon's Bargains Fates, a live `+ Simulate Welkin (30d)` What-If delta, automatic Pull-Order Guardrail warnings when a Weapon precedes a Character in the same phase, and co-featured weapon contingency tags.
- **Living Docs (`TASKS.md`, `CHANGELOG.md`):** Added project task roadmap and engineering changelog, registered in `.agents/rules/living-docs.md`.
- **Lunaris Artifact Fallback (`scripts/sync-snapshot.mjs`, `js/catalog.js`):** Syncs beta/unreleased artifact sets from Lunaris `artifactlist.json` (`setIcon`, `2pc`/`4pc` bonuses) whenever Yatta hasn't published them yet—bringing **7.3 sets `Epochal Advent` (`15049`) and `Empyrean Sojourn` (`15050`)** into `data/live-snapshot.json`.
- **Resin Slack & Launch Prep (`js/prototype-app.js`):** Strategy Strip now compares guaranteed-mat Resin days needed against `daysToNextPhase` (`+Xd Flex` / `On Pace` / `Xd Tight`) and surfaces 7.3 Fragile Resin hold + 48h Launch-Eve 5-Condensed Resin reminders.
- **Confirmed `7.3 Phase 2` Calendar (`js/calculations.js`):** Updated `'7.3-2'` from TBA to **`Varka + Nicole`**.

### Changed & Fixed
- **Weapon Ranking Overhaul & Blind Audit (`js/science/context-engine.js`, `js/science/kit-taxonomy.js`, `scripts/build_weapons_index.py`, `data/weapons_index.json`, `tests/weapon-ranking-audit.test.js`):**
  - Fixed Nicole's signature typo (`"Angelos' Heptade"` → `"Angelos' Heptades"`) and synced missing 6.x/7.x signatures (`Nicole`, `Mitya`, `Vodyanitsa`, `YumemizukiMizuki`) into `context-engine.js` so pinned Signature callouts render reliably.
  - Expanded `build_weapons_index.py` tag extraction (`party_buff`, `er_battery`, `elem_dmg`, `crit_buff`) and rebuilt `data/weapons_index.json`—fixing `Gest of the Mighty Wolf` (`Varka #1`) and `Angelos' Heptades` (`Nicole #1`).
  - Fixed `has_hp_fluctuation` gating (`Furina`, `Neuvillette`, `Wriothesley`, `Lyney`, `Xiao`, `Hu Tao`, `Gaming`), added `baseAtk90` scaling for ATK% carries, gated `def_scale`-coupled passives (`Redhorn`, `Uraku`) and dead `HP%` substats on non-HP/non-healer supports, and scored `atk_buff` + `crit_buff`.
  - Added permanent blind audit suite `tests/weapon-ranking-audit.test.js` verifying `0` broken signatures and `0` off-scaler `#1` leaks across all 127 characters.
- **Unified `Today's Farming Schedule`:** Removed the duplicate domain card from the Strategy Strip and fixed the `d.name !== topDomain.name` dedupe bug that hid domains sharing a name (e.g. `Frozen Citadel`). Tagged the #1 daily match with a `TOP PICK` mint stamp.

---

## [2026-12-04] — Wish & Pity Overhaul, HUD Distill & Hotfixes
### Added
- **Fluid 3-Zone Wish & Pity Breakdown (`js/prototype-app.js`, `prototype.css`, `js/calculations.js`):**
  - Widened modal to `min(94vw, 820px)` with fixed header, scrollable body, and pinned verdict + Save bar.
  - Added 4-preset Pull Goal selector (`C0` · `C0R1` · `C2R1` · `R1`), auto-collapsing Weapon Banner when `C0` is selected.
  - Added calibrated soft/hard pity tick-mark rulers (`0–74–90` Character, `0–63–80` Weapon) and a compact solid-ink verdict stamp.
  - Added inline amber warning when `1 Fate Pt (Guar.)` is selected for a future banner (Fate Points reset on banner rotation).
  - Added full modal focus trap, `aria-pressed` / `aria-live`, `Escape` dirty guard, `Reset` button, and `Retry` on save failure.
- **Today HUD Distill & Polish:** Added 4-cycle Genshin domain tabs (`Mon/Thu` · `Tue/Fri` · `Wed/Sat` · `Sun`), top-4 bottleneck cap with expand toggle, collapsible `Completed (N) ▾` reminders, `Lv.80 Ready / Full Max` dual-bar key, `Vault ›` link on Spare Hero's Wit, and `Escape` target-focus clear.

### Changed & Fixed
- **F2P Wish Defaults (`js/calculations.js`):** Switched `DEFAULT_WISH_GOAL` from paid Welkin/Hymn defaults to conservative F2P (`hasWelkin: false`, `hasBattlePass: false`) and synced countdown days from `patchCal.daysToNextPhase`.
- **Hotfix (`670055e`):** Reset native browser `<button>` chrome on `.p-res-cell-btn` (`Wish Stash`) that caused a white background on desktop, and floored fractional Hero's Wit totals.

---

## [2026-12-03] — Calibrated Resin Dispatch & Sync Hardening
### Added
- **Calibrated Resin Dispatch Ruler Strip (`js/prototype-app.js`, `prototype.css`):** Live `0–200` Original Resin tracker (`+1` per 8 min via `wallet.resinUpdatedAt`, 60s ticker), `0–5` Condensed diamond pips, read-only Fragile Resin bag stamp, and `-20` / `-40` / `Condense` / `-1 Cond` / `Edit` controls.
- **Acquaint Fates (`wallet.acquaintFates`):** Wired into Wish Planner separately from limited pulls.
- **Actionable Error Toasts:** Extended `showToast()` with inline `Retry` buttons and snapshot-and-rollback recovery on failed Apps Script saves (Resin, Mora, Reminders, Wish Plan).

### Fixed
- **Silent Material Hydration Bug:** Fixed `hydrateQueueMaterials()` checking undefined `state.activeView` instead of `state.activeTab` (`'hud'`), and evicted failed fetches so they can retry.
- **Mora Input UX:** Added live compact preview (`= 4.20M`), `aria-expanded`, and `Escape` dismissal on `#p-hud-mora-form`.
- **Design System Maintenance:** Compacted `DESIGN.md` to its token map (`4.3 KB`) with full prose archived at `.impeccable/design-full.md`.
