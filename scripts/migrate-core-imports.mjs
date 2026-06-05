#!/usr/bin/env node
import fs from "fs";
import path from "path";

const ROOT = path.resolve(import.meta.dirname, "..");

const KEEP_LOCAL = new Set([
	"vault-files",
	"inventory-vault",
	"shopping-vault",
	"mcp-setup",
	"ingredient-editor-modal",
	"weight-chart",
	"weights",
]);

function walkDir(dir) {
	const out = [];
	for (const name of fs.readdirSync(dir)) {
		const full = path.join(dir, name);
		if (fs.statSync(full).isDirectory()) out.push(...walkDir(full));
		else if (full.endsWith(".ts") && !full.endsWith(".d.ts")) out.push(full);
	}
	return out;
}

const files = ["main.ts", ...walkDir(path.join(ROOT, "src")), path.join(ROOT, "scripts/migrate-vault-units.ts")];

const importRe =
	/from\s+(['"])(?:\.\.\/|\.\/)?(?:src\/)?utils\/([a-z0-9-]+)\1/g;

for (const filePath of files) {
	if (!fs.existsSync(filePath)) continue;
	let text = fs.readFileSync(filePath, "utf8");
	const original = text;

	text = text.replace(importRe, (full, quote, mod) => {
		if (KEEP_LOCAL.has(mod)) return full;
		return `from ${quote}@diet-tracker/core${quote}`;
	});

	if (text !== original) {
		fs.writeFileSync(filePath, text);
		console.log("updated", path.relative(ROOT, filePath));
	}
}
