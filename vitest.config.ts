import { defineConfig } from "vitest/config";
import * as path from "path";

export default defineConfig({
	resolve: {
		alias: {
			"@diet-tracker/core": path.resolve(__dirname, "packages/diet-core/src/index.ts"),
		},
	},
	test: {
		include: ["packages/diet-core/**/*.test.ts", "src/**/*.test.ts"],
	},
});
