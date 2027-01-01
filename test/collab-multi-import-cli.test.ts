import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { boardPaths } from "@herdr-bots/collab/paths";
import {
  initHome, removeAttachment, seedBasicSource,
} from "./support/collab-multi-import-kit.ts";
import { snapshotTree } from "./support/tree-snapshot.ts";
import { cleanEnv, temporaryRoot } from "./support/board-server.ts";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function runCli(args: string[], cwd: string, extra: Record<string, string> = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd, env: { ...cleanEnv(), BOTS_NO_BOARD: "1", ...extra }, encoding: "utf8", timeout: 30000,
  });
}

test("board migrate help documents import, manifest and store-home options", t => {
  const root = temporaryRoot(t, "hb-multi-cli-help-");
  const result = runCli(["migrate", "--help"], root);
  assert.equal(result.status, 0, result.stderr);
  for (const option of ["--import-from", "--manifest", "--store-home", "--fingerprint", "--dry-run"]) {
    assert.ok(result.stdout.includes(option), `missing ${option} in help`);
  }
});

test("CLI dry-run, manifest import, rerun and blocked execute work with isolated store-home", t => {
  const root = temporaryRoot(t, "hb-multi-cli-import-");
  const source = seedBasicSource(join(root, "source"));
  const target = join(root, "target");
  const caller = join(root, "caller");
  mkdirSync(target, { recursive: true });
  mkdirSync(caller, { recursive: true });
  const sourceBefore = snapshotTree(source.home);
  const targetBefore = snapshotTree(target);
  const dry = runCli([
    "migrate", "--dry-run", "--json", "--import-from", source.home, "--home", caller, "--store-home", target,
  ], root);
  assert.equal(dry.status, 0, dry.stderr);
  const preview = JSON.parse(dry.stdout) as {
    blocked: boolean; dryRun: boolean; fingerprint: string; sources: { sourceId: string }[]; planned: { inserted: number };
  };
  assert.equal(preview.dryRun, true);
  assert.equal(preview.blocked, false);
  assert.ok(preview.sources[0].sourceId.startsWith("src-"));
  assert.deepEqual(snapshotTree(source.home), sourceBefore);
  assert.deepEqual(snapshotTree(target), targetBefore);
  assert.equal(existsSync(boardPaths(target).dir), false);

  const homeOnly = runCli(["migrate", "--dry-run", "--json", "--import-from", source.home, "--home", target], root);
  assert.equal(homeOnly.status, 0, homeOnly.stderr);
  assert.equal((JSON.parse(homeOnly.stdout) as { fingerprint: string }).fingerprint, preview.fingerprint);

  const manifestFile = join(root, "import-manifest.json");
  writeFileSync(manifestFile, JSON.stringify({ sources: ["source"], fingerprint: preview.fingerprint }));
  const executed = runCli(["migrate", "--json", "--manifest", manifestFile, "--store-home", target], root);
  assert.equal(executed.status, 0, executed.stderr);
  const report = JSON.parse(executed.stdout) as {
    blocked: boolean; executed: boolean; imported: number; archived: number; resumed: boolean;
    sources: { archived: boolean; backupDir: string }[];
  };
  assert.equal(report.blocked, false);
  assert.equal(report.executed, true);
  assert.equal(report.imported, preview.planned.inserted);
  assert.equal(report.archived, 1);
  assert.equal(report.resumed, false);
  assert.equal(report.sources[0].archived, true);
  assert.equal(existsSync(boardPaths(source.home).database), false);
  assert.equal(existsSync(boardPaths(target).database), true);
  assert.ok(readFileSync(join(report.sources[0].backupDir, "manifest.json"), "utf8").includes("sourceId"));

  const rerun = runCli(["migrate", "--json", "--manifest", manifestFile, "--store-home", target], root);
  assert.equal(rerun.status, 0, rerun.stderr);
  const rerunReport = JSON.parse(rerun.stdout) as { imported: number; archived: number; resumed: boolean };
  assert.equal(rerunReport.imported, 0);
  assert.equal(rerunReport.archived, 0);
  assert.equal(rerunReport.resumed, true);

  const badManifest = join(root, "bad-manifest.json");
  writeFileSync(badManifest, JSON.stringify({ sources: ["source"], unknown: true }));
  const bad = runCli(["migrate", "--dry-run", "--json", "--manifest", badManifest, "--store-home", target], root);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Unknown import manifest property/);
});

test("CLI blocked and fingerprint-mismatched execution exits non-zero with zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-cli-block-");
  const blockedSource = seedBasicSource(join(root, "blocked"));
  removeAttachment(blockedSource.home, blockedSource.task.id, "att1-brief.txt");
  const blockedTarget = join(root, "blocked-target");
  mkdirSync(blockedTarget, { recursive: true });
  const blockedBefore = snapshotTree(blockedTarget);
  const sourceBefore = snapshotTree(blockedSource.home);
  const dry = runCli(["migrate", "--dry-run", "--json", "--import-from", blockedSource.home, "--store-home", blockedTarget], root);
  assert.equal(dry.status, 0, dry.stderr);
  const preview = JSON.parse(dry.stdout) as { blocked: boolean; conflicts: { kind: string }[] };
  assert.equal(preview.blocked, true);
  assert.ok(preview.conflicts.some(conflict => conflict.kind === "missing_attachment"));
  const executed = runCli(["migrate", "--json", "--import-from", blockedSource.home, "--store-home", blockedTarget], root);
  assert.notEqual(executed.status, 0);
  assert.match(executed.stderr, /Board import blocked/);
  assert.match(executed.stderr, /missing_attachment/);
  assert.deepEqual(snapshotTree(blockedTarget), blockedBefore);
  assert.deepEqual(snapshotTree(blockedSource.home), sourceBefore);

  const source = seedBasicSource(join(root, "fingerprint"));
  const target = join(root, "fingerprint-target");
  initHome(target);
  const targetBefore = snapshotTree(target);
  const fingerprint = runCli(["migrate", "--dry-run", "--json", "--import-from", source.home, "--store-home", target], root);
  assert.equal(fingerprint.status, 0, fingerprint.stderr);
  const mismatch = runCli([
    "migrate", "--json", "--import-from", source.home, "--store-home", target, "--fingerprint", "bad-hash",
  ], root);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /fingerprint mismatch/i);
  assert.deepEqual(snapshotTree(target), targetBefore);
  assert.equal(existsSync(boardPaths(source.home).database), true);
});
