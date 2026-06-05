"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const STAGING = path.join(ROOT, "release", "staging", "diet-tracker");
const MCP_SRC = path.join(ROOT, "mcp-server");

const PLUGIN_FILES = ["main.js", "manifest.json", "styles.css"];

function stagePluginBundle() {
	for (const file of PLUGIN_FILES) {
		const src = path.join(ROOT, file);
		if (!fs.existsSync(src)) {
			throw new Error(`Missing ${file} — run yarn build first`);
		}
	}

	const mcpDist = path.join(MCP_SRC, "dist", "index.js");
	if (!fs.existsSync(mcpDist)) {
		throw new Error("Missing mcp-server/dist/index.js — run yarn build:mcp first");
	}

	fs.rmSync(STAGING, { recursive: true, force: true });
	fs.mkdirSync(path.join(STAGING, "mcp-server"), { recursive: true });

	for (const file of PLUGIN_FILES) {
		fs.copyFileSync(path.join(ROOT, file), path.join(STAGING, file));
	}

	const mcpSetupDoc = path.join(ROOT, "docs", "MCP-SETUP.md");
	if (fs.existsSync(mcpSetupDoc)) {
		fs.copyFileSync(mcpSetupDoc, path.join(STAGING, "MCP-SETUP.md"));
	}

	for (const doc of ["README.md"]) {
		const src = path.join(MCP_SRC, doc);
		if (fs.existsSync(src)) {
			fs.copyFileSync(src, path.join(STAGING, "mcp-server", doc));
		}
	}

	const mcpSkillDir = path.join(MCP_SRC, "diet-tracker-mcp");
	if (fs.existsSync(mcpSkillDir)) {
		fs.cpSync(mcpSkillDir, path.join(STAGING, "mcp-server", "diet-tracker-mcp"), { recursive: true });
	}

	fs.cpSync(path.join(MCP_SRC, "dist"), path.join(STAGING, "mcp-server", "dist"), { recursive: true });
	fs.copyFileSync(path.join(MCP_SRC, "package.json"), path.join(STAGING, "mcp-server", "package.json"));
	fs.copyFileSync(path.join(MCP_SRC, "yarn.lock"), path.join(STAGING, "mcp-server", "yarn.lock"));

	execSync("yarn install --production --frozen-lockfile", {
		cwd: path.join(STAGING, "mcp-server"),
		stdio: "inherit",
	});

	return STAGING;
}

module.exports = { stagePluginBundle, STAGING, ROOT };
