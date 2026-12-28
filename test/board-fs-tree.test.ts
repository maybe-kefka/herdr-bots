import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import {
  BOARD_IMAGE_PREVIEW_LIMIT, BOARD_PREVIEW_LIMIT,
} from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { FS_TREE_DEFAULT_LIMIT } from "../dist/board/server/fs-tree.js";
import { setupHome } from "../dist/runner/index.js";

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const isolatedBoardPort = env.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

async function request(info: { url: string; token: string }, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${info.token}`);
  if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${info.url}${path}`, { ...init, headers });
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-fs-tree-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const boardHome = join(root, "board-home");
  setupHome({ homeDir: boardHome });
  return { root, boardHome };
}

function makeWorkspace(root: string, name = "workspace-a"): {
  workspace: string;
  outside: string;
} {
  const workspace = join(root, name);
  const outside = join(root, `${name}-outside`);
  mkdirSync(workspace, { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "top secret\n");
  return { workspace, outside };
}

async function startBoard(
  t: TestContext,
  options: Parameters<typeof createBoardServer>[0],
) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv(), ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

async function register(info: { url: string; token: string }, home: string): Promise<void> {
  const response = await request(info, "/api/workspaces/register", {
    method: "POST",
    body: JSON.stringify({ home }),
  });
  assert.equal(response.status, 200);
}

function treeUrl(home: string, path: string): string {
  return `/api/fs/tree?home=${encodeURIComponent(home)}&path=${encodeURIComponent(path)}`;
}

function fileUrl(home: string, path: string, extra = ""): string {
  return `/api/fs/file?home=${encodeURIComponent(home)}&path=${encodeURIComponent(path)}${extra}`;
}

test("fs tree lists registered workspace roots lazily with complete flags and deterministic ordering", async t => {
  const { root, boardHome } = fixture(t);
  const { workspace, outside } = makeWorkspace(root);
  mkdirSync(join(workspace, ".git"));
  mkdirSync(join(workspace, ".worktrees", "wt-1"), { recursive: true });
  mkdirSync(join(workspace, "node_modules", "pkg"), { recursive: true });
  mkdirSync(join(workspace, "dist"));
  mkdirSync(join(workspace, "dir2"));
  mkdirSync(join(workspace, "dir10"));
  mkdirSync(join(workspace, "src"));
  writeFileSync(join(workspace, "src", "index.ts"), "export const x = 1;\n");
  writeFileSync(join(workspace, "alpha.txt"), "alpha\n");
  writeFileSync(join(workspace, "beta.txt"), "beta\n");
  writeFileSync(join(workspace, ".env"), "SECRET=1\n");
  symlinkSync(join(outside, "secret.txt"), join(workspace, "escape-file"));
  symlinkSync(outside, join(workspace, "escape-dir"), "dir");
  symlinkSync(join(workspace, "alpha.txt"), join(workspace, "alias.txt"));

  const { info } = await startBoard(t, { home: boardHome });
  await register(info, workspace);

  const response = await request(info, treeUrl(workspace, ""));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const body = await response.json() as {
    home: string; path: string; total: number; truncated: boolean;
    entries: Array<Record<string, unknown>>;
  };
  assert.equal(body.home, workspace);
  assert.equal(body.path, "");
  assert.equal(body.truncated, false);
  assert.equal(body.total, body.entries.length);

  const names = body.entries.map(entry => String(entry.name));
  for (const expected of [
    ".git", ".worktrees", "node_modules", "dist", "dir2", "dir10", "src",
    ".env", "alpha.txt", "alias.txt", "beta.txt", "escape-dir", "escape-file",
  ]) {
    assert.ok(names.includes(expected), `root listing missing ${expected}`);
  }
  assert.equal(names.includes("index.ts"), false, "tree listing must stay single-level and lazy");
  assert.equal(names.includes("wt-1"), false, "worktree child stays hidden until its parent is expanded");

  const dirFlags = body.entries.map(entry => entry.kind === "dir");
  const firstFileIndex = dirFlags.indexOf(false);
  assert.ok(firstFileIndex > 0, "expected both directories and files");
  assert.ok(dirFlags.slice(firstFileIndex).every(isDir => isDir === false), "directories must come before files");
  assert.ok(names.indexOf("dir2") < names.indexOf("dir10"), "names use natural ordering");
  assert.ok(names.indexOf("alpha.txt") < names.indexOf("beta.txt"));

  const byName = new Map(body.entries.map(entry => [String(entry.name), entry]));
  for (const entry of body.entries) {
    const keys = Object.keys(entry).sort();
    if (entry.kind === "dir") {
      assert.deepEqual(keys, ["heavy", "hidden", "kind", "mtimeMs", "name", "path", "symlink"]);
      assert.equal(typeof entry.mtimeMs, "number");
      assert.equal(entry.path, entry.name === "src" ? "src" : entry.path);
    } else {
      assert.deepEqual(keys, ["heavy", "hidden", "kind", "mtimeMs", "name", "path", "size", "symlink"]);
      assert.equal(typeof entry.size, "number");
      assert.equal(typeof entry.mtimeMs, "number");
    }
  }
  assert.equal(byName.get("node_modules")?.heavy, true);
  assert.equal(byName.get(".git")?.heavy, true);
  assert.equal(byName.get("dist")?.heavy, true);
  assert.equal(byName.get("src")?.heavy, false);
  assert.equal(byName.get(".git")?.hidden, true);
  assert.equal(byName.get(".env")?.hidden, true);
  assert.equal(byName.get(".worktrees")?.hidden, true);
  assert.equal(byName.get("src")?.hidden, false);
  assert.equal(byName.get("escape-file")?.symlink, true);
  assert.equal(byName.get("escape-file")?.kind, "file");
  assert.equal(byName.get("escape-dir")?.symlink, true);
  assert.equal(byName.get("escape-dir")?.kind, "dir");
  assert.equal(byName.get("alias.txt")?.symlink, true);
  assert.equal(byName.get("alpha.txt")?.symlink, false);

  const srcResponse = await request(info, treeUrl(workspace, "src"));
  assert.equal(srcResponse.status, 200);
  const srcBody = await srcResponse.json() as { path: string; entries: Array<{ name: string; path: string }> };
  assert.equal(srcBody.path, "src");
  assert.deepEqual(srcBody.entries.map(entry => [entry.name, entry.path]), [["index.ts", "src/index.ts"]]);

  const worktreeResponse = await request(info, treeUrl(workspace, ".worktrees"));
  const worktreeBody = await worktreeResponse.json() as { entries: Array<{ name: string; kind: string }> };
  assert.deepEqual(worktreeBody.entries.map(entry => [entry.name, entry.kind]), [["wt-1", "dir"]]);

  const worktreeChild = await request(info, treeUrl(workspace, ".worktrees/wt-1"));
  assert.equal(worktreeChild.status, 200);
});

test("fs tree reports truncation with total and honours configured limits", async t => {
  assert.equal(FS_TREE_DEFAULT_LIMIT, 2000);
  const { root, boardHome } = fixture(t);
  const { workspace } = makeWorkspace(root);
  const big = join(root, "big-workspace");
  mkdirSync(big, { recursive: true });
  for (let index = 0; index < 2001; index += 1) {
    writeFileSync(join(big, `file-${String(index).padStart(4, "0")}.txt`), "");
  }
  for (let index = 0; index < 6; index += 1) {
    writeFileSync(join(workspace, `item-${index}.txt`), "");
  }

  const { info } = await startBoard(t, { home: boardHome });
  await register(info, workspace);
  await register(info, big);

  const defaultResponse = await request(info, treeUrl(big, ""));
  assert.equal(defaultResponse.status, 200);
  const defaultBody = await defaultResponse.json() as { entries: unknown[]; total: number; truncated: boolean };
  assert.equal(defaultBody.total, 2001);
  assert.equal(defaultBody.entries.length, 2000);
  assert.equal(defaultBody.truncated, true);

  const { info: limitedInfo } = await startBoard(t, { home: boardHome, fsTreeLimit: 3 });
  await register(limitedInfo, workspace);
  const limited = await request(limitedInfo, treeUrl(workspace, ""));
  const limitedBody = await limited.json() as { entries: unknown[]; total: number; truncated: boolean };
  assert.equal(limitedBody.total, 6);
  assert.equal(limitedBody.entries.length, 3);
  assert.equal(limitedBody.truncated, true);

  const { info: wideInfo } = await startBoard(t, { home: boardHome, fsTreeLimit: 50 });
  await register(wideInfo, workspace);
  const wide = await request(wideInfo, treeUrl(workspace, ""));
  const wideBody = await wide.json() as { entries: unknown[]; total: number; truncated: boolean };
  assert.equal(wideBody.total, 6);
  assert.equal(wideBody.entries.length, 6);
  assert.equal(wideBody.truncated, false);
});

test("fs tree supports metadata ETag revalidation with 304 responses", async t => {
  const { root, boardHome } = fixture(t);
  const { workspace } = makeWorkspace(root);
  mkdirSync(join(workspace, "src"));
  writeFileSync(join(workspace, "alpha.txt"), "one\n");
  writeFileSync(join(workspace, "src", "index.ts"), "export const one = 1;\n");

  const { info } = await startBoard(t, { home: boardHome });
  await register(info, workspace);

  const first = await request(info, treeUrl(workspace, ""));
  assert.equal(first.status, 200);
  const etag = first.headers.get("etag");
  assert.ok(etag && /^"[^"]+"$/.test(etag), `expected strong ETag header, got ${etag}`);
  assert.equal(first.headers.get("cache-control"), "no-store");
  const firstBody = await first.json();

  const revalidated = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": etag },
  });
  assert.equal(revalidated.status, 304);
  assert.equal(revalidated.headers.get("etag"), etag);
  assert.equal(revalidated.headers.get("cache-control"), "no-store");
  assert.equal(revalidated.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await revalidated.text(), "", "304 responses must not repeat the payload");

  const weakMatch = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": `W/${etag}` },
  });
  assert.equal(weakMatch.status, 304);

  const listMatch = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": `"stale", ${etag}` },
  });
  assert.equal(listMatch.status, 304);

  const child = await request(info, treeUrl(workspace, "src"), {
    headers: { "If-None-Match": etag },
  });
  assert.equal(child.status, 200, "ETags are scoped to the requested directory");
  const childEtag = child.headers.get("etag");
  assert.ok(childEtag && childEtag !== etag);

  const childRevalidated = await request(info, treeUrl(workspace, "src"), {
    headers: { "If-None-Match": childEtag },
  });
  assert.equal(childRevalidated.status, 304);

  const added = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": etag },
  });
  assert.equal(added.status, 304, "unchanged directory before mutation stays cacheable");
  writeFileSync(join(workspace, "beta.txt"), "two\n");
  const afterAdd = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": etag },
  });
  assert.equal(afterAdd.status, 200);
  const nextEtag = afterAdd.headers.get("etag");
  assert.ok(nextEtag && nextEtag !== etag, "adding an entry changes the ETag");
  const refreshedBody = await afterAdd.json() as { total: number };
  assert.equal(refreshedBody.total, (firstBody as { total: number }).total + 1);

  const future = new Date(Date.now() + 5000);
  utimesSync(join(workspace, "alpha.txt"), future, future);
  const afterTouch = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": nextEtag },
  });
  assert.equal(afterTouch.status, 200, "entry mtime changes invalidate the directory ETag");
  assert.notEqual(afterTouch.headers.get("etag"), nextEtag);

  const unknown = await request(info, treeUrl(workspace, ""), {
    headers: { "If-None-Match": "\"does-not-match\"" },
  });
  assert.equal(unknown.status, 200);
});

test("fs endpoints enforce registered homes, relative paths and realpath boundaries", async t => {
  const { root, boardHome } = fixture(t);
  const { workspace, outside } = makeWorkspace(root);
  mkdirSync(join(workspace, "src"));
  writeFileSync(join(workspace, "src", "index.ts"), "export const ok = true;\n");
  writeFileSync(join(workspace, "notes.txt"), "notes\n");
  symlinkSync(join(outside, "secret.txt"), join(workspace, "escape-file"));
  symlinkSync(outside, join(workspace, "escape-dir"), "dir");
  symlinkSync(join(workspace, "notes.txt"), join(workspace, "alias.txt"));
  symlinkSync(join(outside, "dangling-target.txt"), join(workspace, "dangling-escape-file"));
  symlinkSync(join(outside, "dangling-dir"), join(workspace, "dangling-escape-dir"), "dir");
  symlinkSync(join(workspace, "missing-inside.txt"), join(workspace, "dangling-inside-file"));
  symlinkSync(join(workspace, "missing-inside-dir"), join(workspace, "dangling-inside-dir"), "dir");

  const { info } = await startBoard(t, { home: boardHome });
  await register(info, workspace);

  const unregistered = join(root, "unregistered");
  mkdirSync(unregistered);
  assert.equal((await request(info, treeUrl(unregistered, ""))).status, 403);
  assert.equal((await request(info, fileUrl(unregistered, "notes.txt"))).status, 403);
  assert.equal((await request(info, "/api/fs/tree?home=&path=")).status, 400);
  assert.equal((await request(info, "/api/fs/file?home=")).status, 400);
  assert.equal((await request(info, fileUrl(workspace, ""))).status, 400);
  assert.equal((await request(info, "/api/fs/tree")).status, 400);

  for (const badPath of ["/etc/passwd", "C:\\Windows\\win.ini", "src\\index.ts"]) {
    assert.equal((await request(info, treeUrl(workspace, badPath))).status, 400, `tree must reject ${badPath}`);
    assert.equal((await request(info, fileUrl(workspace, badPath))).status, 400, `file must reject ${badPath}`);
  }
  for (const badPath of ["..", "../board-home", "src/../../etc", "src/.."]) {
    assert.equal((await request(info, treeUrl(workspace, badPath))).status, 403, `tree must reject ${badPath}`);
    assert.equal((await request(info, fileUrl(workspace, badPath))).status, 403, `file must reject ${badPath}`);
  }
  const nulTree = await request(info, `/api/fs/tree?home=${encodeURIComponent(workspace)}&path=${encodeURIComponent("notes\0.txt")}`);
  assert.equal(nulTree.status, 400);
  const nulFile = await request(info, `/api/fs/file?home=${encodeURIComponent(workspace)}&path=${encodeURIComponent("notes\0.txt")}`);
  assert.equal(nulFile.status, 400);

  for (const guarded of [treeUrl(unregistered, ""), treeUrl(workspace, ".."), treeUrl(workspace, "escape-dir")]) {
    const response = await request(info, guarded, { headers: { "If-None-Match": "*" } });
    assert.equal(response.status, 403, `access boundary must be validated before ETag handling: ${guarded}`);
  }
  assert.equal((await request(info, treeUrl(workspace, "escape-dir"))).status, 403, "escaping symlink directory must be rejected");
  assert.equal((await request(info, treeUrl(workspace, "escape-dir/nested"))).status, 403);
  assert.equal((await request(info, fileUrl(workspace, "escape-file"))).status, 403, "escaping symlink file must be rejected");
  assert.equal((await request(info, fileUrl(workspace, "escape-dir/secret.txt"))).status, 403);
  assert.equal((await request(info, fileUrl(workspace, "alias.txt"))).status, 200, "in-root symlink stays readable");

  assert.equal((await request(info, treeUrl(workspace, "dangling-escape-dir"))).status, 403,
    "dangling directory symlink pointing outside the root must be rejected as escaping");
  assert.equal((await request(info, treeUrl(workspace, "dangling-escape-dir/nested"))).status, 403);
  assert.equal((await request(info, fileUrl(workspace, "dangling-escape-file"))).status, 403,
    "dangling file symlink pointing outside the root must be rejected as escaping");
  assert.equal((await request(info, treeUrl(workspace, "dangling-inside-dir"))).status, 404,
    "dangling directory symlink contained in the root stays not found");
  assert.equal((await request(info, fileUrl(workspace, "dangling-inside-file"))).status, 404,
    "dangling file symlink contained in the root stays not found");

  assert.equal((await request(info, treeUrl(workspace, "missing"))).status, 404);
  assert.equal((await request(info, fileUrl(workspace, "missing.txt"))).status, 404);
  assert.equal((await request(info, treeUrl(workspace, "notes.txt"))).status, 400, "tree requires a directory");
  assert.equal((await request(info, fileUrl(workspace, "src"))).status, 400, "file preview requires a regular file");

  const unauthorized = await fetch(`${info.url}${treeUrl(workspace, "")}`);
  assert.equal(unauthorized.status, 401);
});

test("fs file previews text and images read-only with security headers and size limits", async t => {
  const { root, boardHome } = fixture(t);
  const { workspace } = makeWorkspace(root);
  const text = "line one\nline two\n";
  writeFileSync(join(workspace, "readme.md"), text);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03]);
  writeFileSync(join(workspace, "pixel.png"), png);
  writeFileSync(join(workspace, "exact.txt"), Buffer.alloc(BOARD_PREVIEW_LIMIT, 0x61));
  writeFileSync(join(workspace, "over.txt"), Buffer.alloc(BOARD_PREVIEW_LIMIT + 1, 0x61));
  writeFileSync(join(workspace, "exact.png"), "");
  truncateSync(join(workspace, "exact.png"), BOARD_IMAGE_PREVIEW_LIMIT);
  writeFileSync(join(workspace, "over.png"), "");
  truncateSync(join(workspace, "over.png"), BOARD_IMAGE_PREVIEW_LIMIT + 1);

  const { info } = await startBoard(t, { home: boardHome });
  await register(info, workspace);

  const textResponse = await request(info, fileUrl(workspace, "readme.md"));
  assert.equal(textResponse.status, 200);
  assert.equal(textResponse.headers.get("cache-control"), "no-store");
  assert.equal(textResponse.headers.get("x-content-type-options"), "nosniff");
  const textBody = await textResponse.json() as Record<string, unknown>;
  assert.equal(textBody.home, workspace);
  assert.equal(textBody.path, "readme.md");
  assert.equal(textBody.kind, "text");
  assert.equal(textBody.content, text);
  assert.equal(textBody.size, Buffer.byteLength(text));
  assert.equal(typeof textBody.mime, "string");
  assert.equal("rawUrl" in textBody, false);

  const rawOnText = await request(info, fileUrl(workspace, "readme.md", "&raw=1"));
  assert.equal(rawOnText.status, 415);

  const imageResponse = await request(info, fileUrl(workspace, "pixel.png"));
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get("cache-control"), "no-store");
  assert.equal(imageResponse.headers.get("x-content-type-options"), "nosniff");
  const imageBody = await imageResponse.json() as {
    home: string; path: string; kind: string; mime: string; size: number; rawUrl: string;
  };
  assert.equal(imageBody.kind, "image");
  assert.equal(imageBody.path, "pixel.png");
  assert.equal(imageBody.mime, "image/png");
  assert.equal(imageBody.size, png.length);
  assert.match(imageBody.rawUrl, /^\/api\/fs\/file\?/);
  assert.match(imageBody.rawUrl, /raw=1/);
  assert.equal("content" in imageBody, false);

  const rawResponse = await request(info, imageBody.rawUrl);
  assert.equal(rawResponse.status, 200);
  assert.equal(rawResponse.headers.get("content-type"), "image/png");
  assert.equal(rawResponse.headers.get("content-length"), String(png.length));
  assert.equal(rawResponse.headers.get("cache-control"), "no-store");
  assert.equal(rawResponse.headers.get("x-content-type-options"), "nosniff");
  assert.equal(rawResponse.headers.get("x-frame-options"), "DENY");
  assert.match(rawResponse.headers.get("content-security-policy") ?? "", /default-src 'none'/);
  assert.deepEqual(Buffer.from(await rawResponse.arrayBuffer()), png);

  const exactText = await request(info, fileUrl(workspace, "exact.txt"));
  assert.equal(exactText.status, 200);
  const exactTextBody = await exactText.json() as { size: number; content: string };
  assert.equal(exactTextBody.size, BOARD_PREVIEW_LIMIT);
  assert.equal(exactTextBody.content.length, BOARD_PREVIEW_LIMIT);

  const overText = await request(info, fileUrl(workspace, "over.txt"));
  assert.equal(overText.status, 413);
  const overTextBody = await overText.json() as { error: string; limit: number };
  assert.equal(overTextBody.limit, BOARD_PREVIEW_LIMIT);
  assert.match(overTextBody.error, /2 MiB/);

  const exactImage = await request(info, fileUrl(workspace, "exact.png"));
  assert.equal(exactImage.status, 200);
  const exactImageBody = await exactImage.json() as { kind: string; size: number };
  assert.equal(exactImageBody.kind, "image");
  assert.equal(exactImageBody.size, BOARD_IMAGE_PREVIEW_LIMIT);

  const overImage = await request(info, fileUrl(workspace, "over.png"));
  assert.equal(overImage.status, 413);
  const overImageBody = await overImage.json() as { error: string; limit: number };
  assert.equal(overImageBody.limit, BOARD_IMAGE_PREVIEW_LIMIT);
  assert.match(overImageBody.error, /32 MiB/);
});

test("fs endpoints isolate registered workspaces when clients switch home", async t => {
  const { root, boardHome } = fixture(t);
  const first = join(root, "first-ws");
  const second = join(root, "second-ws");
  mkdirSync(first, { recursive: true });
  mkdirSync(second, { recursive: true });
  writeFileSync(join(first, "only-first.txt"), "first\n");
  writeFileSync(join(second, "only-second.txt"), "second\n");

  const { info } = await startBoard(t, { home: boardHome });
  await register(info, first);
  await register(info, second);

  const firstTree = await request(info, treeUrl(first, ""));
  const firstBody = await firstTree.json() as { home: string; entries: Array<{ name: string }> };
  assert.equal(firstBody.home, first);
  assert.ok(firstBody.entries.some(entry => entry.name === "only-first.txt"));

  const secondTree = await request(info, treeUrl(second, ""));
  const secondBody = await secondTree.json() as { home: string; entries: Array<{ name: string }> };
  assert.equal(secondBody.home, second);
  assert.deepEqual(secondBody.entries.map(entry => entry.name), ["only-second.txt"]);

  const crossRead = await request(info, fileUrl(first, "only-second.txt"));
  assert.equal(crossRead.status, 404, "a workspace cannot read files from another workspace path");
  const ownRead = await request(info, fileUrl(first, "only-first.txt"));
  assert.equal(ownRead.status, 200);
  assert.equal((await ownRead.json() as { content: string }).content, "first\n");
});
