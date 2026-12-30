import { mkdirSync, symlinkSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Only share the compiler. build-workspaces links @herdr-bots/* to this sandbox's packages.
mkdirSync("node_modules");
symlinkSync(dirname(fileURLToPath(import.meta.resolve("typescript/package.json"))), "node_modules/typescript", "junction");
await import("./build-workspaces.mjs");
