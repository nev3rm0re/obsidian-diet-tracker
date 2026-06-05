import * as path from "path";
import { execSync } from "child_process";
import { existsSync, readdirSync, statSync } from "fs";

export const MCP_SERVER_NAME = "diet-tracker";

export interface McpServerEntry {
	command: string;
	args: string[];
	env: { VAULT_PATH: string };
}

export interface McpInstallLocation {
	pluginDir: string;
	entryPath: string;
}

/** Default plugin folder under Obsidian configDir (preferred). */
export function defaultPluginDir(configDir: string, manifestId: string): string {
	return path.join(configDir, "plugins", manifestId);
}

/** Legacy helper — prefer configDir-based resolution in Obsidian. */
export function resolvePluginDir(
	configDir: string,
	manifestId: string,
	manifestDir?: string
): string {
	if (manifestDir && path.isAbsolute(manifestDir)) return manifestDir;
	return defaultPluginDir(configDir, manifestId);
}

export function getMcpEntrypointPath(pluginDir: string): string {
	return path.join(pluginDir, "mcp-server", "dist", "index.js");
}

function mcpEntryExists(entryPath: string): boolean {
	try {
		return statSync(entryPath).isFile();
	} catch {
		return false;
	}
}

export function isMcpBundlePresent(pluginDir: string): boolean {
	return mcpEntryExists(getMcpEntrypointPath(path.resolve(pluginDir)));
}

/** Paths to probe when manifest.dir or vault layout differs. */
export function listMcpBundleCandidateDirs(
	configDir: string,
	vaultPath: string,
	manifestId: string,
	manifestDir?: string
): string[] {
	const candidates: string[] = [];

	const add = (dir: string | undefined) => {
		if (!dir?.trim()) return;
		if (path.isAbsolute(dir)) {
			candidates.push(path.normalize(dir));
			return;
		}
		candidates.push(path.normalize(path.join(vaultPath, dir)));
		candidates.push(path.normalize(path.join(configDir, dir)));
	};

	add(manifestDir);
	candidates.push(defaultPluginDir(configDir, manifestId));
	candidates.push(path.join(vaultPath, ".obsidian", "plugins", manifestId));

	return [...new Set(candidates)];
}

export function findMcpInstall(
	configDir: string,
	vaultPath: string,
	manifestId: string,
	manifestDir?: string
): McpInstallLocation | null {
	for (const pluginDir of listMcpBundleCandidateDirs(configDir, vaultPath, manifestId, manifestDir)) {
		const entryPath = getMcpEntrypointPath(pluginDir);
		if (mcpEntryExists(entryPath)) {
			return { pluginDir, entryPath };
		}
	}
	return null;
}

/** GUI apps (Obsidian) often lack shell PATH — probe common install locations. */
export function detectNodeVersion(): string | null {
	const home = process.env.HOME ?? "";
	const pathParts = [
		process.env.PATH,
		"/opt/homebrew/bin",
		"/usr/local/bin",
		`${home}/.nvm/current/bin`,
	].filter(Boolean);

	const nvmNodes: string[] = [];
	try {
		const nvmRoot = path.join(home, ".nvm", "versions", "node");
		for (const version of readdirSync(nvmRoot).sort().reverse()) {
			nvmNodes.push(path.join(nvmRoot, version, "bin", "node"));
		}
	} catch {
		// no nvm
	}

	const candidates = [
		"node",
		"/opt/homebrew/bin/node",
		"/usr/local/bin/node",
		path.join(home, ".nvm", "current", "bin", "node"),
		...nvmNodes,
	];

	for (const bin of candidates) {
		if (bin !== "node" && !existsSync(bin)) continue;
		try {
			const cmd = bin === "node" ? "node -v" : `"${bin}" -v`;
			const version = execSync(cmd, {
				encoding: "utf-8",
				env: { ...process.env, PATH: pathParts.join(":") },
				stdio: ["ignore", "pipe", "ignore"],
			}).trim();
			if (version.startsWith("v")) return version;
		} catch {
			// try next candidate
		}
	}

	return null;
}

export function buildMcpServerEntry(vaultPath: string, pluginDir: string): McpServerEntry {
	return {
		command: "node",
		args: [getMcpEntrypointPath(pluginDir)],
		env: { VAULT_PATH: vaultPath },
	};
}

export function buildClaudeDesktopConfig(
	vaultPath: string,
	pluginDir: string
): { mcpServers: Record<string, McpServerEntry> } {
	return {
		mcpServers: {
			[MCP_SERVER_NAME]: buildMcpServerEntry(vaultPath, pluginDir),
		},
	};
}

/** Claude Code project `.mcp.json` uses the same shape as Desktop config. */
export function buildClaudeCodeMcpJson(
	vaultPath: string,
	pluginDir: string
): { mcpServers: Record<string, McpServerEntry> } {
	return buildClaudeDesktopConfig(vaultPath, pluginDir);
}

export function formatClaudeDesktopConfigJson(vaultPath: string, pluginDir: string): string {
	return JSON.stringify(buildClaudeDesktopConfig(vaultPath, pluginDir), null, 2);
}

export function buildClaudeCodeCommand(vaultPath: string, pluginDir: string): string {
	const entrypoint = getMcpEntrypointPath(pluginDir);
	return (
		`claude mcp add --transport stdio --env VAULT_PATH=${JSON.stringify(vaultPath)} ` +
		`--scope project ${MCP_SERVER_NAME} -- node ${JSON.stringify(entrypoint)}`
	);
}

export function mergeMcpJsonContent(
	existingContent: string | null | undefined,
	vaultPath: string,
	pluginDir: string
): string {
	let data: { mcpServers?: Record<string, McpServerEntry> } = {};
	if (existingContent?.trim()) {
		data = JSON.parse(existingContent) as { mcpServers?: Record<string, McpServerEntry> };
	}
	if (!data.mcpServers) {
		data.mcpServers = {};
	}
	data.mcpServers[MCP_SERVER_NAME] = buildMcpServerEntry(vaultPath, pluginDir);
	return `${JSON.stringify(data, null, 2)}\n`;
}

export const MCP_JSON_VAULT_PATH = ".mcp.json";
