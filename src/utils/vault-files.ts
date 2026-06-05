import { TFile, type App } from "obsidian";

export async function ensureVaultParentFolders(app: App, filePath: string): Promise<void> {
	const parts = filePath.split("/");
	parts.pop();
	if (parts.length === 0) return;

	const { vault } = app;
	let currentPath = "";
	for (const part of parts) {
		currentPath = currentPath ? `${currentPath}/${part}` : part;
		if (!vault.getAbstractFileByPath(currentPath)) {
			await vault.createFolder(currentPath);
		}
	}
}

/** Open a vault note, creating an empty file first if missing. */
export async function openOrCreateVaultFile(app: App, path: string, initialContent = ""): Promise<void> {
	const { vault, workspace } = app;
	const existing = vault.getAbstractFileByPath(path);
	let file: TFile;

	if (existing instanceof TFile) {
		file = existing;
	} else {
		await ensureVaultParentFolders(app, path);
		file = await vault.create(path, initialContent);
	}

	await workspace.getLeaf(false).openFile(file);
}
