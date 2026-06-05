// scripts/migrate-vault-units.ts
import { readFileSync, writeFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

// src/utils/ingredient-servings-csv.ts
function parseIngredientServingsCSV(content) {
  const lines = content.trim().split("\n");
  if (lines.length <= 1)
    return [];
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line)
      continue;
    const parts = parseCSVLine(line);
    if (parts.length < 6 || !parts[0] || !parts[1])
      continue;
    const amount = parseFloat(parts[3]);
    if (isNaN(amount) || amount <= 0)
      continue;
    const baseUnit = parts[4]?.toLowerCase();
    if (baseUnit !== "g" && baseUnit !== "ml")
      continue;
    rows.push({
      ingredient: parts[0],
      serving_id: parts[1],
      label: parts[2] || parts[1],
      amount,
      base_unit: baseUnit,
      is_default: parseBool(parts[5])
    });
  }
  return rows;
}
function getServingRowsForIngredient(allRows, ingredientId) {
  return allRows.filter((r) => r.ingredient === ingredientId);
}
function parseBool(val) {
  if (!val || !val.trim())
    return false;
  const v = val.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}
function parseCSVLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

// src/utils/serving-units.ts
var NUTRITION_STANDARD_AMOUNT = 100;
function inferNutritionBaseFromLegacyUnit(unit) {
  const lower = unit.toLowerCase();
  if (lower.includes("ml") || lower.includes("l"))
    return "ml";
  return "g";
}
function parseLegacyUnit(unit) {
  const lower = unit.toLowerCase();
  const weightInName = lower.match(/_(\d+(?:\.\d+)?)\s*(g|ml)\b/);
  if (weightInName) {
    return {
      referenceAmount: parseFloat(weightInName[1]),
      baseUnit: weightInName[2]
    };
  }
  const standard = lower.match(/^(\d+(?:\.\d+)?)\s*(g|ml)$/);
  if (standard) {
    return {
      referenceAmount: parseFloat(standard[1]),
      baseUnit: standard[2]
    };
  }
  const parenWeight = lower.match(/\(?~?(\d+(?:\.\d+)?)\s*(g|ml)\b/);
  if (parenWeight) {
    return {
      referenceAmount: parseFloat(parenWeight[1]),
      baseUnit: parenWeight[2]
    };
  }
  const leadingNumber = lower.match(/^(\d+(?:\.\d+)?)/);
  if (leadingNumber) {
    return {
      referenceAmount: parseFloat(leadingNumber[1]),
      baseUnit: inferNutritionBaseFromLegacyUnit(unit)
    };
  }
  return {
    referenceAmount: NUTRITION_STANDARD_AMOUNT,
    baseUnit: inferNutritionBaseFromLegacyUnit(unit)
  };
}

// src/utils/ingredient-serving-resolver.ts
function isStandardNutritionUnit(unit) {
  const parsed = parseLegacyUnit(unit);
  const compact = unit.toLowerCase().replace(/\s/g, "");
  return parsed.referenceAmount === 100 && /^100(g|ml)/.test(compact);
}
function extractServingId(unit) {
  const lower = unit.toLowerCase().trim();
  const named = lower.match(/^1([a-z_]+?)_\d+(?:\.\d+)?(?:g|ml)/);
  if (named)
    return named[1].replace(/_/g, "");
  const onePrefix = lower.match(/^1([a-z_]+)$/);
  if (onePrefix)
    return onePrefix[1];
  const paren = lower.match(/^([a-z_]+)\s*\(/);
  if (paren)
    return paren[1];
  if (/^[a-z_]+$/.test(lower))
    return lower;
  return lower.replace(/[^a-z0-9_]+/g, "_").replace(/^_|_$/g, "").slice(0, 32) || "serving";
}

// src/utils/part-unit-migration.ts
var INGREDIENT_UNIT_ALIASES = {
  egg_whole_large: { "1egg": "large_egg", egg: "large_egg" }
};
function legacyUnitCandidates(unit, ingredientId) {
  const trimmed = unit.trim();
  const out = [];
  const alias = INGREDIENT_UNIT_ALIASES[ingredientId]?.[trimmed];
  if (alias)
    out.push(alias);
  const extracted = extractServingId(trimmed);
  if (extracted && extracted !== trimmed)
    out.push(extracted);
  if (/^can_\d+/i.test(trimmed) || /^1can_\d+/i.test(trimmed))
    out.push("can");
  if (/^1slice_\d+/i.test(trimmed))
    out.push("slice");
  if (/^1pouch_\d+/i.test(trimmed))
    out.push("pouch");
  if (/^1piece_\d+/i.test(trimmed))
    out.push("piece");
  if (/^1glass_\d+/i.test(trimmed))
    out.push("glass");
  if (/^1scoop$/i.test(trimmed))
    out.push("scoop");
  const paren = trimmed.match(/^([a-z_]+)\s*\(/i);
  if (paren)
    out.push(paren[1].toLowerCase());
  return [...new Set(out.filter(Boolean))];
}
function migrateLegacyPartUnit(part, servingRows2 = []) {
  const unit = part.unit?.trim();
  if (!unit)
    return part;
  if (unit === "g" || unit === "ml" || isStandardNutritionUnit(unit)) {
    return part;
  }
  const ingredientServings = getServingRowsForIngredient(servingRows2, part.ingredient);
  const servingIds = new Set(ingredientServings.map((r) => r.serving_id));
  if (servingIds.has(unit))
    return part;
  for (const candidate of legacyUnitCandidates(unit, part.ingredient)) {
    if (servingIds.has(candidate)) {
      return { ...part, unit: candidate };
    }
  }
  if (ingredientServings.length === 0) {
    const [first] = legacyUnitCandidates(unit, part.ingredient);
    if (first && first !== unit) {
      return { ...part, unit: first };
    }
  }
  return part;
}

// src/utils/meals-migration.ts
function mealToEntry(meal) {
  const singlePart = meal.parts.length === 1;
  const ingName = singlePart ? meal.parts[0].ingredient.replace(/_/g, " ").toLowerCase() : "";
  const mealName = meal.name.toLowerCase();
  const looksLikeIngredient = singlePart && (mealName === ingName || mealName === ingName + "s" || mealName.includes(ingName));
  return {
    id: meal.id,
    type: looksLikeIngredient ? "ingredient" : "meal",
    name: meal.name,
    show: meal.show,
    parts: meal.parts.map((p) => normalizePart(p))
  };
}
function migrateSlot(slot) {
  if (slot.entries?.length) {
    return {
      id: slot.id,
      name: slot.name,
      status: slot.status || "planned",
      plannedTime: slot.plannedTime,
      loggedAt: slot.loggedAt,
      entries: slot.entries.map((e) => ({
        ...e,
        parts: e.parts.map(normalizePart)
      }))
    };
  }
  const entries = (slot.meals || []).map(mealToEntry);
  return {
    id: slot.id,
    name: slot.name,
    status: slot.status || "planned",
    plannedTime: slot.plannedTime,
    loggedAt: slot.loggedAt,
    entries
  };
}
function migrateDayPlan(plan) {
  return {
    ...plan,
    slots: plan.slots.map(migrateSlot)
  };
}

// src/utils/meals-json.ts
function normalizePart(part) {
  const migrated = migrateLegacyPartUnit(part);
  return {
    ...migrated,
    plannedTotal: migrated.plannedTotal ?? migrated.quantity
  };
}
function formatDayPlan(plan) {
  const cleaned = {
    ...plan,
    slots: plan.slots.map((slot) => {
      const copy = { ...slot };
      delete copy.meals;
      return copy;
    })
  };
  return JSON.stringify(cleaned, null, 2);
}
function formatMealTemplates(data) {
  return JSON.stringify(data, null, 2);
}

// scripts/migrate-vault-units.ts
var dietDir = process.argv[2] ?? join(process.env.HOME ?? "", "Obsidian/Persona/Diet");
var servingsPath = join(dietDir, "ingredient-servings.csv");
var daysDir = join(dietDir, "days");
var templatesPath = join(dietDir, "meal-templates.json");
var servingRows = parseIngredientServingsCSV(readFileSync(servingsPath, "utf8"));
function applyServingMigration(plan) {
  return {
    ...plan,
    slots: plan.slots.map((slot) => ({
      ...slot,
      entries: (slot.entries ?? []).map((entry) => ({
        ...entry,
        parts: entry.parts.map((p) => migrateLegacyPartUnit(p, servingRows))
      }))
    }))
  };
}
function migrateDayFile(raw) {
  const parsed = JSON.parse(raw);
  const migrated = applyServingMigration(migrateDayPlan(parsed));
  const output = formatDayPlan(migrated) + "\n";
  return { output, changed: output !== raw && output !== raw.trimEnd() + "\n" ? true : output.trim() !== raw.trim() };
}
function logUnitDiffs(before, after) {
  for (const slot of after.slots) {
    for (const entry of slot.entries ?? []) {
      for (const part of entry.parts) {
        const legacy = findPart(before, part.ingredient, entry.name);
        if (legacy && legacy.unit !== part.unit) {
          console.log(`  ${before.date} ${entry.name}: ${legacy.unit} \u2192 ${part.unit} (${part.ingredient})`);
        }
      }
    }
  }
}
function findPart(plan, ingredientId, entryName) {
  for (const slot of plan.slots) {
    const entries = slot.entries ?? slot.meals ?? [];
    for (const entry of entries) {
      if (entry.name !== entryName)
        continue;
      const part = entry.parts.find((p) => p.ingredient === ingredientId);
      if (part)
        return part;
    }
  }
  return void 0;
}
var total = 0;
for (const name of readdirSync(daysDir)) {
  if (!name.endsWith(".json"))
    continue;
  const filePath = join(daysDir, name);
  const raw = readFileSync(filePath, "utf8");
  const before = JSON.parse(raw);
  const { output, changed } = migrateDayFile(raw);
  if (changed) {
    const after = JSON.parse(output);
    logUnitDiffs(before, after);
    writeFileSync(filePath, output);
    console.log(`${name}: updated`);
    total++;
  }
}
if (statSync(templatesPath, { throwIfNoEntry: false })) {
  const raw = readFileSync(templatesPath, "utf8");
  const templates = JSON.parse(raw);
  let templateChanges = 0;
  for (const template of templates.templates) {
    for (let i = 0; i < template.parts.length; i++) {
      const part = template.parts[i];
      const next = migrateLegacyPartUnit(part, servingRows);
      if (next.unit !== part.unit) {
        console.log(`  template ${template.name}: ${part.unit} \u2192 ${next.unit}`);
        template.parts[i] = next;
        templateChanges++;
      }
    }
  }
  if (templateChanges > 0) {
    writeFileSync(templatesPath, formatMealTemplates(templates) + "\n");
    console.log(`meal-templates.json: ${templateChanges} part(s) updated`);
  }
}
console.log(`Done. ${total} day file(s) updated in ${dietDir}`);
