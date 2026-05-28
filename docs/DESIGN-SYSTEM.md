# Diet Tracker — UI Design System

Reference for Obsidian plugin UI. Follow these patterns when adding or changing widgets, modals, and tables.

## Identifiers vs display names

| Concept | Storage | UI |
|--------|---------|-----|
| Ingredient id | `ingredient` column in CSV (snake_case, stable) | Secondary hint only — never primary label |
| Display name | `display_name` column (optional) | Primary label in lists and tables |

Use `getIngredientDisplayName()` from `src/utils/ingredient-display.ts`. If `display_name` is empty, fall back to id with underscores replaced by spaces.

**Never** show raw ids as the main title unless the user is explicitly editing the id field (add flow shows id preview only).

## Destructive actions (delete)

**Do not** use `×` text buttons for delete.

Use `mountDeleteButton()` from `src/ui/diet-actions.ts`:

- Icon: Lucide `trash-2` at rest, `trash` (open lid) on hover
- Style: `.diet-btn-icon.diet-btn-icon-danger` — muted error color at rest, solid error background on hover
- **Always** call `confirm()` with a clear message before deleting persisted data
- Include the human display name in the confirm message, not only the id

For modal footer delete actions (larger targets), use Obsidian's `mod-warning` text button — still require confirmation.

```typescript
mountDeleteButton(parent, {
  label: "Delete ingredient",
  confirmMessage: `Delete "${displayName}"? This cannot be undone.`,
  onDelete: async () => { /* … */ },
});
```

## Icon action buttons (non-destructive)

Use `mountIconButton()` from `src/ui/diet-actions.ts` with Lucide icons via Obsidian `setIcon`:

- Edit → `pencil`
- Duplicate → `copy`
- Servings / units → `ruler`
- Refresh → `refresh-cw`

Class: `.diet-btn-icon` (neutral). Group row actions in a flex container; fade in on row hover where appropriate.

## Tables

- **Browse lists**: read-only cells; no inline double-click editing
- **Edit data**: open a modal (view → edit pattern) or dedicated editor panel
- Primary column: display name + muted subtitle (id · per 100 g/ml)
- Numeric macro columns: right-aligned, one decimal via `formatNumber`
- Empty state: centered, muted, actionable hint

## Modals

- Title: display name (edit) or action ("Add New Ingredient")
- Primary save: `mod-cta`
- Cancel: default button
- Destructive: `mod-warning` + confirm — never primary CTA
- Forms: `.input-group`, `.form-row`, `.modal-actions` (existing plugin classes)
- Edit mode: show fixed id as read-only hint; do not allow changing ids that appear in meal logs

## Colors & tokens

Prefer Obsidian CSS variables:

| Role | Variable |
|------|----------|
| Destructive text/border | `var(--text-error)` |
| Primary action | `var(--interactive-accent)` |
| Muted / secondary | `var(--text-muted)`, `var(--text-faint)` |
| Borders | `var(--background-modifier-border)` |
| Hover surfaces | `var(--background-modifier-hover)` |

## Migration checklist for legacy UI

When touching an older widget:

1. Replace `×` delete with `mountDeleteButton`
2. Replace id-as-title with `getIngredientDisplayName`
3. Move inline table editing into modals where users edit persisted records
4. Reuse `.diet-btn-icon` instead of one-off button classes
