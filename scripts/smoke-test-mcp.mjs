#!/usr/bin/env node
/**
 * Smoke-test the Diet Tracker MCP server over stdio.
 * Usage: VAULT_PATH=~/Obsidian node scripts/smoke-test-mcp.mjs
 */
import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mcpEntry =
	process.env.MCP_ENTRY ??
	path.join(root, "mcp-server/dist/index.js");
const vaultPath = process.env.VAULT_PATH ?? path.join(process.env.HOME ?? "", "Obsidian");

function sendLine(stream, message) {
	stream.write(JSON.stringify(message) + "\n");
}

async function main() {
	const stderrLines = [];
	const server = spawn("node", [mcpEntry], {
		env: { ...process.env, VAULT_PATH: vaultPath },
		stdio: ["pipe", "pipe", "pipe"],
	});

	server.stderr.on("data", chunk => {
		const text = chunk.toString().trim();
		if (text) stderrLines.push(text);
	});

	const responses = [];
	server.stdout.on("data", chunk => {
		for (const line of chunk.toString().split("\n").filter(Boolean)) {
			try {
				responses.push(JSON.parse(line));
			} catch {
				// ignore
			}
		}
	});

	sendLine(server.stdin, {
		jsonrpc: "2.0",
		id: 1,
		method: "initialize",
		params: {
			protocolVersion: "2024-11-05",
			capabilities: {},
			clientInfo: { name: "smoke-test", version: "1.0" },
		},
	});

	await new Promise(r => setTimeout(r, 300));
	sendLine(server.stdin, { jsonrpc: "2.0", method: "notifications/initialized" });

	sendLine(server.stdin, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });

	const today = new Date().toISOString().slice(0, 10);
	sendLine(server.stdin, {
		jsonrpc: "2.0",
		id: 3,
		method: "tools/call",
		params: { name: "get_day_plan", arguments: { date: today } },
	});

	await new Promise(r => setTimeout(r, 800));
	server.kill();

	const initOk = responses.some(r => r.id === 1 && r.result?.serverInfo?.name === "diet-tracker");
	const tools = responses.find(r => r.id === 2)?.result?.tools ?? [];
	const dayPlan = responses.find(r => r.id === 3);

	console.log(`MCP entry: ${mcpEntry}`);
	console.log(`VAULT_PATH: ${vaultPath}`);
	console.log(`Initialize: ${initOk ? "OK" : "FAIL"}`);
	console.log(`Tools listed: ${tools.length}${tools.length ? ` (e.g. ${tools[0].name})` : ""}`);
	if (dayPlan?.result) {
		console.log(`get_day_plan (${today}): OK`);
	} else if (dayPlan?.error) {
		console.log(`get_day_plan: ERROR ${dayPlan.error.message ?? JSON.stringify(dayPlan.error)}`);
	} else {
		console.log("get_day_plan: no response");
	}

	if (stderrLines.length) {
		console.log("\nServer stderr:");
		for (const line of stderrLines) console.log(`  ${line}`);
	}

	const ok = initOk && tools.some(t => t.name === "get_day_plan") && tools.some(t => t.name === "get_ingredient_servings") && tools.some(t => t.name === "get_inventory_overview") && !stderrLines.some(l => l.includes("SyntaxError"));
	if (!ok) {
		process.exitCode = 1;
		console.log("\nSmoke test FAILED");
	} else {
		console.log("\nSmoke test PASSED");
	}
}

main().catch(err => {
	console.error(err);
	process.exit(1);
});
