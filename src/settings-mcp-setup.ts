import { FileSystemAdapter, Notice, Platform, Setting } from "obsidian";
import type DietTrackerPlugin from "../main";
import {
	formatClaudeDesktopConfigJson,
	buildClaudeCodeCommand,
	detectNodeVersion,
	findMcpInstall,
	listMcpBundleCandidateDirs,
	mergeMcpJsonContent,
	MCP_JSON_VAULT_PATH,
} from "./utils/mcp-setup";

const CLAUDE_DESKTOP_CONFIG_HINT =
	"macOS: ~/Library/Application Support/Claude/claude_desktop_config.json";

function getVaultPath(plugin: DietTrackerPlugin): string | null {
	const adapter = plugin.app.vault.adapter;
	if (adapter instanceof FileSystemAdapter) {
		return adapter.getBasePath();
	}
	return null;
}

function getMcpContext(plugin: DietTrackerPlugin) {
	const vaultPath = getVaultPath(plugin);
	if (!vaultPath) return null;
	const configDir = plugin.app.vault.configDir;
	return {
		vaultPath,
		configDir,
		manifestId: plugin.manifest.id,
		manifestDir: plugin.manifest.dir,
		install: findMcpInstall(configDir, vaultPath, plugin.manifest.id, plugin.manifest.dir),
	};
}

async function findMcpInstallViaAdapter(
	plugin: DietTrackerPlugin
): Promise<ReturnType<typeof findMcpInstall>> {
	const ctx = getMcpContext(plugin);
	if (!ctx) return null;
	if (ctx.install) return ctx.install;

	const rel = `.obsidian/plugins/${ctx.manifestId}/mcp-server/dist/index.js`;
	try {
		if (await plugin.app.vault.adapter.exists(rel)) {
			const pluginDir = `${ctx.configDir}/plugins/${ctx.manifestId}`;
			return { pluginDir, entryPath: `${pluginDir}/mcp-server/dist/index.js` };
		}
	} catch {
		// fall through
	}
	return null;
}

export async function copyClaudeDesktopMcpConfig(plugin: DietTrackerPlugin): Promise<boolean> {
	const ctx = getMcpContext(plugin);
	const install = (await findMcpInstallViaAdapter(plugin)) ?? ctx?.install;
	if (!ctx) {
		new Notice("Vault path unavailable on this platform");
		return false;
	}
	const pluginDir = install?.pluginDir ?? `${ctx.configDir}/plugins/${ctx.manifestId}`;
	const json = formatClaudeDesktopConfigJson(ctx.vaultPath, pluginDir);
	await navigator.clipboard.writeText(json);
	new Notice("Claude Desktop MCP config copied to clipboard");
	return true;
}

export async function installClaudeCodeMcpConfigInVault(plugin: DietTrackerPlugin): Promise<boolean> {
	const install = await findMcpInstallViaAdapter(plugin);
	if (!install) {
		new Notice("MCP bundle missing — reinstall the plugin");
		return false;
	}
	const ctx = getMcpContext(plugin);
	if (!ctx) {
		new Notice("Vault path unavailable on this platform");
		return false;
	}

	let existing: string | null = null;
	if (await plugin.app.vault.adapter.exists(MCP_JSON_VAULT_PATH)) {
		existing = await plugin.app.vault.adapter.read(MCP_JSON_VAULT_PATH);
	}

	const content = mergeMcpJsonContent(existing, ctx.vaultPath, install.pluginDir);
	await plugin.app.vault.adapter.write(MCP_JSON_VAULT_PATH, content);
	new Notice(`Wrote ${MCP_JSON_VAULT_PATH} — open this vault in Claude Code and run /mcp`);
	return true;
}

export function renderMcpSetupSection(containerEl: HTMLElement, plugin: DietTrackerPlugin): void {
	if (!Platform.isDesktopApp) {
		containerEl.createEl("p", {
			cls: "setting-item-description",
			text: "MCP setup requires Obsidian desktop (Node.js on your machine).",
		});
		return;
	}

	const ctx = getMcpContext(plugin);
	const nodeVersion = detectNodeVersion();

	const prereq = containerEl.createDiv({ cls: "diet-mcp-prereq" });
	const nodeLine = prereq.createEl("p");
	if (nodeVersion) {
		nodeLine.createEl("span", { text: `Node.js: ${nodeVersion} ✓` });
	} else {
		nodeLine.createEl("span", { text: "Node.js: not found — install Node.js 18+ " });
		nodeLine.createEl("a", {
			text: "nodejs.org",
			href: "https://nodejs.org/",
		});
		nodeLine.createEl("span", {
			text: " (MCP still works from Terminal/Claude if node is on your shell PATH)",
		});
	}

	const bundleLine = prereq.createEl("p", { text: "MCP server bundle: checking…" });
	const debugBlock = prereq.createDiv({ cls: "diet-mcp-debug" });

	const renderBundleStatus = (install: ReturnType<typeof findMcpInstall>, viaAdapter = false) => {
		bundleLine.empty();
		if (install) {
			const suffix = viaAdapter ? " (via vault adapter)" : "";
			bundleLine.setText(`MCP server bundle: installed ✓${suffix}`);
			bundleLine.createEl("br");
			bundleLine.createEl("span", {
				cls: "setting-item-description",
				text: install.entryPath,
			});
			debugBlock.empty();
		} else if (ctx) {
			bundleLine.setText("MCP server bundle: missing — reinstall the plugin");
			debugBlock.empty();
			debugBlock.createEl("p", {
				cls: "setting-item-description",
				text: "Checked these locations (mcp-server/dist/index.js):",
			});
			const list = debugBlock.createEl("ul");
			for (const dir of listMcpBundleCandidateDirs(
				ctx.configDir,
				ctx.vaultPath,
				ctx.manifestId,
				ctx.manifestDir
			)) {
				list.createEl("li", { text: `${dir}/mcp-server/dist/index.js` });
			}
			if (ctx.manifestDir) {
				debugBlock.createEl("p", {
					cls: "setting-item-description",
					text: `manifest.dir: ${ctx.manifestDir}`,
				});
			}
		}
	};

	renderBundleStatus(ctx?.install ?? null);
	void findMcpInstallViaAdapter(plugin).then(adapterInstall => {
		if (adapterInstall) renderBundleStatus(adapterInstall, true);
	});

	if (!ctx) {
		prereq.createEl("p", { text: "Vault path unavailable — cannot generate MCP config." });
		return;
	}

	const pluginDir =
		ctx.install?.pluginDir ?? `${ctx.configDir}/plugins/${ctx.manifestId}`;

	containerEl.createEl("h4", { text: "Claude Desktop" });
	containerEl.createEl("p", {
		cls: "setting-item-description",
		text: "Claude → Settings → Developer → Edit Config. Merge the copied JSON under mcpServers, then restart Claude.",
	});
	containerEl.createEl("p", {
		cls: "setting-item-description",
		text: `Config file: ${CLAUDE_DESKTOP_CONFIG_HINT}`,
	});

	new Setting(containerEl)
		.setName("Copy Claude Desktop config")
		.setDesc("Copies MCP server JSON to your clipboard")
		.addButton(btn =>
			btn.setButtonText("Copy config").setCta().onClick(async () => {
				await copyClaudeDesktopMcpConfig(plugin);
			})
		);

	containerEl.createEl("h4", { text: "Claude Code CLI" });
	containerEl.createEl("p", {
		cls: "setting-item-description",
		text: "Run the command in a terminal, or install .mcp.json into this vault for project-scoped MCP.",
	});

	new Setting(containerEl)
		.setName("Copy Claude Code command")
		.setDesc("One-liner: claude mcp add …")
		.addButton(btn =>
			btn.setButtonText("Copy command").onClick(async () => {
				const cmd = buildClaudeCodeCommand(ctx.vaultPath, pluginDir);
				await navigator.clipboard.writeText(cmd);
				new Notice("Claude Code command copied to clipboard");
			})
		);

	new Setting(containerEl)
		.setName("Install .mcp.json in vault")
		.setDesc(`Writes or merges ${MCP_JSON_VAULT_PATH} at the vault root`)
		.addButton(btn =>
			btn.setButtonText("Install in vault").onClick(async () => {
				await installClaudeCodeMcpConfigInVault(plugin);
			})
		);

	containerEl.createEl("p", {
		cls: "setting-item-description",
		text: "If Claude Code does not load .mcp.json, enable project MCP in .claude/settings.local.json (enableAllProjectMcpServers: true).",
	});
	containerEl.createEl("p", {
		cls: "setting-item-description",
		text: "Guides: MCP-SETUP.md (this folder), mcp-server/diet-tracker-mcp/SKILL.md (agent skill), mcp-server/diet-tracker-mcp/SKILL.example.md (install in Claude Code).",
	});
}
