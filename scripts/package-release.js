"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const { stagePluginBundle, STAGING, ROOT } = require("./stage-plugin");

const RELEASE_DIR = path.join(ROOT, "release");
const ZIP_PATH = path.join(RELEASE_DIR, "diet-tracker.zip");

stagePluginBundle();

fs.mkdirSync(RELEASE_DIR, { recursive: true });
if (fs.existsSync(ZIP_PATH)) {
	fs.rmSync(ZIP_PATH);
}

execSync(`zip -r "${ZIP_PATH}" diet-tracker`, {
	cwd: path.join(STAGING, ".."),
	stdio: "inherit",
});

console.log(`\nRelease package: ${ZIP_PATH}`);
