"use strict";

/**
 * @module Check of a published release
 * @description Installs the published package in a new empty folder and loads it with `require`. It is not packed
 * (`files` holds only `index.js`). Usage: `node scripts/check-published.js [version]`; with no argument it checks
 * the version of `package.json`.
 *
 * Steps of the owner for release 2.0.0:
 * 1. Register the trusted publisher on npmjs.com: repository `PLR2388/parse-server-sendinblue-email-adapter`,
 *    workflow `publish.yml`.
 * 2. Push tag `v2.0.0`.
 * 3. Run `npx -y node@22 scripts/check-published.js` and `npx -y node@26 scripts/check-published.js`.
 * 4. Run `npm view @plr2388/parse-server-sendinblue-email-adapter@2.0.0 dist.attestations --json`.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const process = require("node:process");
const { spawnSync } = require("node:child_process");
const pkg = require("../package.json");

/**
 * @function check
 * @description Installs a package spec in a folder, then requires it from there.
 * @param {string} spec The package and version, as `<name>@<version>`
 * @param {string} dir The empty folder to install in
 * @returns {string} What went wrong; an empty string when the package loads and exports a function
 */
function check(spec, dir) {
    const install = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--prefix", dir, spec], {
        stdio: "inherit",
        shell: process.platform === "win32" // shortcut: npm is a .cmd file on Windows, not needed elsewhere
    });
    if (install.status !== 0) {
        return `npm install ${spec} failed`;
    }
    try {
        const adapter = require(path.join(dir, "node_modules", pkg.name));
        return typeof adapter === "function" ? "" : `${spec} does not export a function`;
    } catch (error) {
        return `require of ${spec} failed: ${error.message}`;
    }
}

/**
 * @function checkInTempDir
 * @description Runs `check` in a new empty temporary folder, which is always removed afterwards.
 * @param {string} spec The package and version, as `<name>@<version>`
 * @returns {string} What went wrong; an empty string when the package loads and exports a function
 */
function checkInTempDir(spec) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-published-"));
    try {
        return check(spec, dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/**
 * @function main
 * @description Checks the package, then reports on stdout (exit 0) or stderr (exit 1).
 * @returns {void}
 */
function main() {
    const spec = `${pkg.name}@${process.argv[2] || pkg.version}`;
    const problem = checkInTempDir(spec);
    if (problem) {
        console.error(`check-published: ${problem}`);
        process.exitCode = 1;
    } else {
        console.log(`check-published: ${spec} loads with require on Node ${process.version}`);
    }
}

main();
