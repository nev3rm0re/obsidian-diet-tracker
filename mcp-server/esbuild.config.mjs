import esbuild from "esbuild";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

await esbuild.build({
	entryPoints: [path.join(__dirname, "src/index.ts")],
	bundle: true,
	platform: "node",
	format: "esm",
	outfile: path.join(__dirname, "dist/index.js"),
	banner: { js: "#!/usr/bin/env node" },
	external: ["@modelcontextprotocol/sdk", "zod"],
	alias: {
		"@diet-tracker/core": path.join(root, "packages/diet-core/src/index.ts"),
	},
	sourcemap: true,
});

console.log("MCP bundle written to dist/index.js");
