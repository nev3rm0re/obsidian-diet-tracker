# Diet Tracker — UI Design System

Reference for Obsidian plugin UI. Follow these patterns when adding or changing widgets, modals, and tables.

See also: [COMPONENTS.md](./COMPONENTS.md) for where each piece lives in code.

---

## Identifiers vs display names

| Concept | Storage | UI |
|--------|---------|-----|
| Ingredient id | `ingredient` column in CSV (snake_case, stable) | Secondary hint only — never primary label |
| Display name | `display_name` column (optional) | Primary label in lists and tables |

Use `getIngredientDisplayName()` from `src/utils/ingredient-display.ts`. If `display_name` is empty, fall back to id with underscores replaced by spaces.

**Never** show raw ids as the main title unless the user is explicitly editing the id field (add flow shows id preview only).

For logged entries, use the **planned entry name** — do not rebuild titles from part contents when logging.

---

## Action buttons

### Delete

**Do not** use `×` text buttons for delete.

Use `mountDeleteButton()` from `src/ui/diet-actions.ts`:

- Icon: Lucide `trash-2` at rest, `trash` (open lid) on hover
- Style: `.diet-btn-icon.diet-btn-icon-danger` — muted error at rest, solid error background on hover
- **Always** call `confirm()` with a clear message before deleting persisted data
- Include the human display name in the confirm message, not only the id

Modal footer delete: Obsidian `mod-warning` text button — still require confirmation.

### Log (primary)

Use `mountLogButton()` for “eat / log this” actions:

- Icon: `utensils` (fork & knife)
- Style: `.diet-btn-icon-primary`
- Used on meal-time headers and primary log actions in **Today**

### Other icon actions

Use `mountIconButton()` with Lucide icons via Obsidian `setIcon`:

| Action | Icon |
|--------|------|
| Edit | `pencil` |
| Duplicate | `copy` |
| Servings / units | `ruler` |
| Refresh | `refresh-cw` |
| Add to inventory | `refrigerator` (same as Inventory nav) |

Class: `.diet-btn-icon` (neutral). Group row actions in a flex container; fade in on row hover where appropriate.

### Overflow menu (secondary row actions)

For infrequent per-part actions (Eat, Delete on meal parts), use `mountOverflowMenu()` — `more-horizontal` icon. Keeps planned tables compact; menu is scoped per row (each button gets its own menu instance).

---

## Tables

### Database browse (Ingredients, Inventory, Targets)

- **Read-only cells** — no inline double-click editing
- **Edit data** — open a modal (view → edit pattern)
- Primary column: display name + muted subtitle (id · per 100 g/ml)
- Numeric macro columns: **right-aligned**, one decimal via `formatNumber`
- Empty state: centered, muted, actionable hint

### Macro tables in Today (planned & logged)

Class: `.macros-table` inside `.slot-card.planned` or `.slot-card.logged`.

- **Flat layout** — no rounded boxes around entry rows (`.entry-item`: transparent, no padding)
- **Macro columns** — minimum width (`width: 1%`, `white-space: nowrap`), values right-aligned
- **Ingredient column** — takes remaining width; prefer `nowrap` on names where possible
- **Alcohol** — show in Carbs column when present (no separate alcohol column in tables)
- **Meal subtotal** — only when entry has >1 shown ingredient; label “Subtotal”
- **Meal time subtotal** — only when meal time has >1 shown entry; label “Meal time subtotal”

Logged meal times: no green-bordered cards — flat list with aligned macro columns in headers.

---

## Modals

- Title: display name (edit) or action (“Add New Ingredient”, “Add meal time”)
- Primary save: `mod-cta`
- Cancel: default button
- Destructive: `mod-warning` + confirm — never primary CTA
- Forms: `.input-group`, `.form-row`, `.modal-actions`
- Edit mode: show fixed id as read-only hint; do not allow changing ids that appear in meal logs

### Ingredient form

Combined nutrition base control:

**Macros are per** `[amount]` `[g | ml]`

- Amount: numeric input (~6ch wide)
- Base unit: dropdown `g` or `ml`
- ABV field: visible only when base is `ml`
- Macro fields (P/F/C/Fib/kcal): compact numeric inputs (~5 characters)
- Soft kcal validation when kcal + P + F + C filled: warn if kcal ≠ 4P + 4C + 9F (fiber excluded)
- Log units: **Manage log units…** opens `ServingsEditorModal` (not inline broken “add unit” form)
- `skip_use_first` exists in CSV but no UI checkbox (Use First uses lot expiry/urgency instead)

---

## Today view layout

### Header (3/5 + 2/5)

- Left (~3/5): date line, day type select (rest/training), phase name on same row, macro target progress block below
- Right (~2/5): “Weight” label + value left, diffs right-aligned with `kg`; “Trend (7d)” / “Trend (14d)” below; tiny weight chart with integer Y axis

### Sections

Order: **Use first** → **Log** → **Plan** → footer actions (**Export MD**, spine, **+ Meal time**)

- Planned times sorted by `plannedTime`; display with `~` prefix (e.g. `~10:00`)
- Logged times sorted by `loggedAt` / planned time
- Inventory warnings only on **planned** items, not logged

### Terminology in UI

Always **meal time** (not “slot”) in labels, buttons, modals, and confirms.

---

## View shell & nav

- Nav generated by `renderDietTrackerNav()` — flush to top of view, no extra padding hacks
- Page views with title: `mountDietTrackerViewShell({ title: "…", fillHeight: true })`
- **Today** omits shell title (widget renders its own header)
- Templates and Targets use the same shell as Ingredients/Inventory for consistent spacing

---

## Colors & tokens

Prefer Obsidian CSS variables:

| Role | Variable |
|------|----------|
| Destructive text/border | `var(--text-error)` |
| Primary action | `var(--interactive-accent)` |
| Muted / secondary | `var(--text-muted)`, `var(--text-faint)` |
| Borders | `var(--background-modifier-border)` |
| Hover surfaces | `var(--background-modifier-hover)` |

Planned meal time accent: left border `var(--interactive-accent)` on `.slot-card.planned` (outer card only where still used).

---

## Migration checklist for older UI

When touching an older widget:

1. Replace `×` delete with `mountDeleteButton`
2. Replace id-as-title with `getIngredientDisplayName`
3. Move inline table editing into modals for persisted records
4. Reuse `.diet-btn-icon` instead of one-off button classes
5. Use flat macro tables in Today (no nested rounded entry boxes)
6. Use **meal time** in user-facing copy

---

## Today header — kcal band chart

- **Kcal column only** uses `renderKcalDayChart()` — not the generic macro progress bar.
- **Orange** (`#e67e22`) = eaten kcal; **blue** (`#3498db`) = planned-only kcal stacked after eaten.
- **Green band** = target min–max range on the same scale.
- Footer text: `{eaten} eaten` + remaining vs **eaten only** (not eaten+planned).

---

## Weight — desktop sidebar vs mobile strip

| Context | Pattern |
|---------|---------|
| Desktop | `WeightSidebarView` in right sidebar (auto-opens with Today). `renderDietWeightPanel` mode `sidebar`. |
| Mobile | Compact strip in Today header only (`mode: compact`). No sidebar weight view content. |

Reuse `src/ui/diet-weight-panel.ts` for all weight panel rendering.

---

## Mobile Today (`.is-mobile` on view shell)

Set via `Platform.isMobile` in `mountDietTrackerViewShell()`.

- Planned slots: no left accent border; reduced padding.
- Planned part rows: ingredient + qty/unit on first line; macro columns inline on second line (table headers hidden).
- Form controls: compact fixed-height qty/unit inputs (avoid oversized native touch styling).
- Meal servings: `×N` badge (`entry-servings-badge`) — does not rescale part quantity inputs.
