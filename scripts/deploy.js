"use strict";

const fs = require("fs");
const path = require("path");
const { stagePluginBundle, STAGING } = require("./stage-plugin");

const DEFAULT_VAULT = "/Users/4ev3rm0re/Obsidian";
const VAULT_PATH = process.env.VAULT_PATH || DEFAULT_VAULT;
const DEST = path.join(VAULT_PATH, ".obsidian", "plugins", "diet-tracker");

stagePluginBundle();

fs.mkdirSync(DEST, { recursive: true });

for (const entry of fs.readdirSync(STAGING)) {
	const src = path.join(STAGING, entry);
	const target = path.join(DEST, entry);
	fs.cpSync(src, target, { recursive: true });
}

console.log(`\nDeployed to ${DEST}`);
