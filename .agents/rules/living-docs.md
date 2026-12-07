# Living Specification & Design Docs Rule

Treat `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json`, `TASKS.md`, and `CHANGELOG.md` as living documents for AaruDB:

1. **Product & Math Specs (`PRODUCT.md`):** Whenever we finalize and keep new product features, planner formulas, calendar rules, or data/ETL pipelines, update `PRODUCT.md` in the same session so product truth never lags behind the codebase.
2. **Visual System & Sidecar (`DESIGN.md` + `.impeccable/design.json`):** Whenever visual tokens, typography, layout structure, or component patterns are finalized and kept (never during throwaway or rolled-back experiments), update `DESIGN.md` and regenerate `.impeccable/design.json` right afterward so the sidecar stays in sync and `impeccable doctor` stays clean.
3. **Task List & Changelog (`TASKS.md` + `CHANGELOG.md`):** Whenever a feature, hotfix, or planned task is added or shipped, update `TASKS.md` (moving completed items to Recently Shipped) and append a concise entry to `CHANGELOG.md` (keeping `js/changelog.js` for curated in-app player release notes).
4. **Never pollute canonical specs mid-spike:** If a visual direction is still experimental or gets rolled back, leave `DESIGN.md` and `.impeccable/design.json` untouched until the user confirms the direction.
