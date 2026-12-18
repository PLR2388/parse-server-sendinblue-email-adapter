"use strict";

/**
 * @module Package contents
 * @description It reads package.json, package-lock.json and
 * .gitignore fresh from disk (no require, so no stale cache), and runs one child process: `npm pack --dry-run --json`
 * from the repository root, which reads only local files. It makes no network call and reads no environment variable.
 * `git ls-files package-lock.json` is not proven here: a spec does not run git.
 */
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const PACK_TIMEOUT_MS = 60000;

const PACKED_FILES = ["LICENSE", "README.md", "index.js", "package.json"];
const PEER_RANGE = "^9.0.0";
const ENGINES_NODE = ">=22.13.0";
const LOCK_VERSION = 3;

/**
 * @function readJson
 * @description Reads a JSON file of the repository root, fresh from disk.
 * @param {string} name File name at the repository root
 * @returns {object} The parsed content
 */
function readJson(name) {
    return JSON.parse(fs.readFileSync(path.join(ROOT, name), "utf8"));
}

/**
 * @function readGitignoreLines
 * @description Reads .gitignore, split on line breaks, each line trimmed.
 * @returns {string[]} The trimmed lines
 */
function readGitignoreLines() {
    return fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8").split(/\r?\n/).map((line) => line.trim());
}

// One `npm pack --dry-run` for the whole file: the two pack tests read the same list.
let packedPaths = null;

/**
 * @function readPackedPaths
 * @description Runs `npm pack --dry-run --json` from the repository root, once, and returns the sorted file paths.
 * @returns {string[]} The paths the pack would hold
 */
function readPackedPaths() {
    if (packedPaths === null) {
        const out = execFileSync("npm", ["pack", "--dry-run", "--json"], {
            cwd: ROOT,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
            timeout: PACK_TIMEOUT_MS
        });
        packedPaths = JSON.parse(out)[0].files.map((f) => f.path).sort();
    }
    return packedPaths;
}

describe("package contents", () => {
    describe("a files list", () => {
        it("npm pack --dry-run lists only LICENSE, README.md, index.js and package.json", () => {
            expect(readPackedPaths()).toEqual(PACKED_FILES);
        }, PACK_TIMEOUT_MS);

        it("files is index.js and scripts stay test and lint", () => {
            const pkg = readJson("package.json");
            expect(pkg.files).toEqual(["index.js"]);
            // the file-list check is this spec, so no new script
            expect(Object.keys(pkg.scripts).sort()).toEqual(["lint", "test"]);
        });
    });

    describe("engines", () => {
        it("engines node requires 22.13 or later", () => {
            const pkg = readJson("package.json");
            expect(pkg.engines && pkg.engines.node).toBe(ENGINES_NODE);
        });
    });

    describe("parse-server is an optional peer dependency", () => {
        it("parse-server is a peer dependency and not a dependency", () => {
            const pkg = readJson("package.json");
            // ^9.0.0 includes 9.12.0, the version the contract spec is written against
            expect(pkg.peerDependencies && pkg.peerDependencies["parse-server"]).toBe(PEER_RANGE);
            expect(Object.keys(pkg.dependencies || {})).not.toContain("parse-server");
        });

        it("parse-server peer is marked optional", () => {
            const pkg = readJson("package.json");
            expect(pkg.peerDependenciesMeta && pkg.peerDependenciesMeta["parse-server"]).toEqual({ optional: true });
        });

        it("lock has no parse-server and its root entry matches package.json", () => {
            const pkg = readJson("package.json");
            const lock = readJson("package-lock.json");
            expect(Object.keys(lock.packages)).not.toContain("node_modules/parse-server");
            const root = lock.packages[""];
            for (const key of ["peerDependencies", "peerDependenciesMeta", "engines"]) {
                expect(pkg[key]).toBeDefined();
                expect(root[key]).toEqual(pkg[key]);
            }
        });
    });

    describe("package-lock.json is tracked", () => {
        it("lock exists and matches package.json and .gitignore does not list it", () => {
            // a fresh clone has the lock file only if git tracks it
            expect(fs.existsSync(path.join(ROOT, "package-lock.json"))).toBe(true);
            const lock = readJson("package-lock.json");
            expect(lock.lockfileVersion).toBe(LOCK_VERSION);
            expect(lock.name).toBe(readJson("package.json").name);
            const lockLines = readGitignoreLines().filter((line) => line.includes("package-lock"));
            expect(lockLines).toEqual([]);
        });
    });
});
