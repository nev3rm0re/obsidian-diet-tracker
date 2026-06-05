import { describe, expect, it } from "vitest";
import {
	buildClaudeCodeCommand,
	buildClaudeDesktopConfig,
	defaultPluginDir,
	detectNodeVersion,
	findMcpInstall,
	formatClaudeDesktopConfigJson,
	getMcpEntrypointPath,
	isMcpBundlePresent,
	listMcpBundleCandidateDirs,
	mergeMcpJsonContent,
	MCP_SERVER_NAME,
	resolvePluginDir,
} from "./mcp-setup";

const VAULT = "/Users/me/Obsidian";
const CONFIG = "/Users/me/Obsidian/.obsidian";
const PLUGIN = "/Users/me/Obsidian/.obsidian/plugins/diet-tracker";

describe("mcp-setup", () => {
	it("resolves plugin dir from configDir when manifest.dir is missing", () => {
		expect(defaultPluginDir(CONFIG, "diet-tracker")).toBe(PLUGIN);
		expect(resolvePluginDir(CONFIG, "diet-tracker")).toBe(PLUGIN);
		expect(resolvePluginDir(CONFIG, "diet-tracker", "/custom/path")).toBe("/custom/path");
	});

	it("lists candidate dirs including configDir and vault fallback", () => {
		const dirs = listMcpBundleCandidateDirs(CONFIG, VAULT, "diet-tracker");
		expect(dirs).toContain(PLUGIN);
	});

	it("builds entrypoint path under plugin dir", () => {
		expect(getMcpEntrypointPath(PLUGIN)).toBe(
			"/Users/me/Obsidian/.obsidian/plugins/diet-tracker/mcp-server/dist/index.js"
		);
	});

	it("finds MCP install in repo when dist exists", () => {
		const install = findMcpInstall(
			"/Users/4ev3rm0re/Projects/obsidian-diet-tracker/.obsidian",
			"/Users/4ev3rm0re/Projects/obsidian-diet-tracker",
			"diet-tracker",
			"/Users/4ev3rm0re/Projects/obsidian-diet-tracker"
		);
		expect(install?.entryPath).toBe(
			"/Users/4ev3rm0re/Projects/obsidian-diet-tracker/mcp-server/dist/index.js"
		);
	});

	it("builds Claude Desktop config with absolute paths and VAULT_PATH", () => {
		const config = buildClaudeDesktopConfig(VAULT, PLUGIN);
		expect(config.mcpServers[MCP_SERVER_NAME]).toEqual({
			command: "node",
			args: [getMcpEntrypointPath(PLUGIN)],
			env: { VAULT_PATH: VAULT },
		});
	});

	it("formats Desktop config as JSON", () => {
		const json = formatClaudeDesktopConfigJson(VAULT, PLUGIN);
		expect(JSON.parse(json)).toEqual(buildClaudeDesktopConfig(VAULT, PLUGIN));
	});

	it("builds Claude Code CLI command", () => {
		const cmd = buildClaudeCodeCommand(VAULT, PLUGIN);
		expect(cmd).toContain('VAULT_PATH="/Users/me/Obsidian"');
		expect(cmd).toContain("--scope project diet-tracker");
		expect(cmd).toContain('node "/Users/me/Obsidian/.obsidian/plugins/diet-tracker/mcp-server/dist/index.js"');
	});

	it("merges into existing .mcp.json preserving other servers", () => {
		const existing = JSON.stringify({
			mcpServers: {
				other: { command: "echo", args: ["hi"], env: { VAULT_PATH: "x" } },
			},
		});
		const merged = JSON.parse(mergeMcpJsonContent(existing, VAULT, PLUGIN)) as {
			mcpServers: Record<string, unknown>;
		};
		expect(merged.mcpServers.other).toEqual({
			command: "echo",
			args: ["hi"],
			env: { VAULT_PATH: "x" },
		});
		expect(merged.mcpServers[MCP_SERVER_NAME]).toEqual(
			buildClaudeDesktopConfig(VAULT, PLUGIN).mcpServers[MCP_SERVER_NAME]
		);
	});

	it("creates .mcp.json when none exists", () => {
		const merged = JSON.parse(mergeMcpJsonContent(null, VAULT, PLUGIN)) as {
			mcpServers: Record<string, unknown>;
		};
		expect(Object.keys(merged.mcpServers)).toEqual([MCP_SERVER_NAME]);
	});

	it("detectNodeVersion returns v-prefixed string when node is installed", () => {
		const version = detectNodeVersion();
		if (version) {
			expect(version).toMatch(/^v\d+/);
		}
	});

	it("isMcpBundlePresent is false for missing path", () => {
		expect(isMcpBundlePresent("/nonexistent/plugin-dir")).toBe(false);
	});

	it("findMcpInstall locates deployed vault bundle", () => {
		const install = findMcpInstall(
			"/Users/4ev3rm0re/Obsidian/.obsidian",
			"/Users/4ev3rm0re/Obsidian",
			"diet-tracker"
		);
		expect(install?.entryPath).toBe(
			"/Users/4ev3rm0re/Obsidian/.obsidian/plugins/diet-tracker/mcp-server/dist/index.js"
		);
	});
});
