import { withBoardDatabase } from "./support/board-database.ts";
import { onBoardCleanup, temporaryRoot } from "./support/board-server.ts";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, closeSync, existsSync, ftruncateSync, mkdirSync, openSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { boardPaths } from "@herdr-bots/collab/paths";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { ARTIFACT_MAX_FILE_BYTES, addArtifact, artifactToView, listArtifacts, readArtifact, readArtifactEntries, readArtifactText, removeArtifact } from "@herdr-bots/collab/artifacts";
import { createBoardServer } from "@herdr-bots/board/server";
import { setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { createSnapshotFenceState, reconcileArtifactsSnapshot } from "@herdr-bots/board-ui/app/providers/snapshot";
import { artifactHash, parseHashParam } from "@herdr-bots/board-ui/shared/lib/hash";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function fixture(t: TestContext) {
  const root = temporaryRoot(t, "hb-board-artifacts-");
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env, overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return { ...env, ...overrides };
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env, encoding: "utf8", timeout: 20000 });
}

function runCliAsync(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function rawGet(baseUrl: string, rawPath: string): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  const url = new URL(baseUrl);
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest({
      hostname: url.hostname,
      port: Number(url.port),
      path: rawPath,
      method: "GET",
    }, response => {
      const chunks: Buffer[] = [];
      response.on("data", chunk => chunks.push(Buffer.from(chunk)));
      response.on("end", () => resolvePromise({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.on("error", reject);
    req.end();
  });
}

function assertSandboxSecurityHeaders(headers: Record<string, string | string[] | undefined>, where: string): void {
  const csp = String(headers["content-security-policy"] ?? "");
  assert.equal(csp, "sandbox allow-scripts allow-forms", `${where} CSP`);
  assert.equal(/allow-same-origin/.test(csp), false, `${where} must never allow same-origin`);
  assert.equal(String(headers["x-content-type-options"] ?? ""), "nosniff", `${where} nosniff`);
  assert.equal(String(headers["referrer-policy"] ?? ""), "no-referrer", `${where} referrer`);
  assert.equal(String(headers["cache-control"] ?? ""), "no-store", `${where} cache`);
  assert.equal(String(headers["access-control-allow-origin"] ?? ""), "*", `${where} anonymous CORS for ES modules`);
  assert.equal(headers["access-control-allow-credentials"], undefined, `${where} must never allow credentials`);
}

test("artifact store keeps atomic 0600 metadata, 0700 dir, idempotent --name updates and safe classification", async t => {
  const { root, home } = fixture(t);
  const proto = join(root, "proto");
  mkdirSync(join(proto, "assets"), { recursive: true });
  writeFileSync(join(proto, "index.html"), "<!doctype html><link rel=\"stylesheet\" href=\"./styles.css\"><script src=\"./app.js\"></script>");
  writeFileSync(join(proto, "styles.css"), "body { color: #111; }");
  writeFileSync(join(proto, "app.js"), "console.log('prototype');");
  writeFileSync(join(proto, "assets", "logo.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(root, "report.md"), "# Report\n\nAll good.\n");
  writeFileSync(join(root, "single.html"), "<!doctype html><h1>Single HTML</h1>");
  writeFileSync(join(root, "single.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(root, "notes.bin"), Buffer.from([1, 2, 3, 4]));
  const gallery = join(root, "gallery");
  mkdirSync(join(gallery, "nested"), { recursive: true });
  writeFileSync(join(gallery, "one.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(gallery, "nested", "two.webp"), Buffer.from([0x52, 0x49, 0x46, 0x46]));
  writeFileSync(join(root, "outside-secret.txt"), "OUTSIDE_SECRET");
  symlinkSync(join(root, "outside-secret.txt"), join(gallery, "escape.txt"));

  const added = addArtifact({ home, target: proto, name: "proto", title: "Prototype", scope: "review" });
  assert.equal(added.created, true);
  assert.match(added.artifact.id, /^art-/);
  assert.equal(added.artifact.name, "proto");
  assert.equal(added.artifact.kind, "html");
  assert.equal(added.artifact.entry, "index.html");
  assert.equal(added.artifact.sourceType, "local");
  assert.equal(added.artifact.source, realpathSync(proto));
  assert.match(added.artifact.readToken ?? "", /^[A-Za-z0-9_-]{32}$/);
  const { database: metadataFile, dir: artifactDir } = boardPaths(home);
  assert.equal(existsSync(metadataFile), true);
  if (process.platform !== "win32") {
    assert.equal(statSync(metadataFile).mode & 0o777, 0o600);
    assert.equal(statSync(artifactDir).mode & 0o777, 0o700);
  }
  const first = readArtifact(home, added.artifact.id);
  assert.equal(first.name, "proto");
  assert.equal(first.title, "Prototype");

  await new Promise(resolvePromise => setTimeout(resolvePromise, 5));
  const updated = addArtifact({ home, target: proto, name: "proto", title: "Prototype v2" });
  assert.equal(updated.created, false);
  assert.equal(updated.updated, true);
  assert.equal(updated.artifact.id, added.artifact.id);
  assert.equal(updated.artifact.createdAt, first.createdAt);
  assert.equal(updated.artifact.readToken, first.readToken);
  assert.ok(updated.artifact.updatedAt >= first.updatedAt);
  assert.equal(updated.artifact.title, "Prototype v2");
  assert.equal(updated.artifact.scope, "review");
  assert.equal(listArtifacts(home).length, 1);
  withBoardDatabase(home, db => {
    assert.throws(() => db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,title,scope,kind,source_type,source,
      entry,read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "corrupt", "workspace", "ws-unknown", "Corrupt", null, "bogus", "local",
      proto, null, first.readToken, home, first.createdAt, first.updatedAt,
    ), /CHECK constraint failed/);
  });
  assert.equal(listArtifacts(home).some(entry => entry.id === "corrupt"), false, "invalid kind metadata is rejected");

  const singleHtml = addArtifact({ home, target: join(root, "single.html"), name: "single-page" }).artifact;
  assert.equal(singleHtml.kind, "html");
  assert.equal(singleHtml.entry, null);
  assert.equal(singleHtml.sourceType, "local");
  const singleHtmlView = artifactToView(singleHtml);
  assert.equal(singleHtmlView.exists, true);
  assert.equal(singleHtmlView.isDirectory, false);
  assert.match(singleHtmlView.sandboxPath ?? "", /^\/a\/[A-Za-z0-9_-]{32}\/single\.html$/);

  const galleryArtifact = addArtifact({ home, target: gallery, name: "gallery" }).artifact;
  assert.equal(galleryArtifact.kind, "images");
  assert.equal(galleryArtifact.entry, null);
  const entries = readArtifactEntries(galleryArtifact);
  assert.deepEqual(entries.map(entry => entry.path).sort(), ["nested/two.webp", "one.png"]);
  assert.ok(entries.every(entry => entry.image));

  const singleImage = addArtifact({ home, target: join(root, "single.png"), name: "shot" }).artifact;
  assert.equal(singleImage.kind, "images");
  const markdown = addArtifact({ home, target: join(root, "report.md"), name: "report" }).artifact;
  assert.equal(markdown.kind, "markdown");
  const text = readArtifactText(markdown);
  assert.match(text.content, /# Report/);
  assert.equal(text.truncated, false);
  const plain = addArtifact({ home, target: join(root, "notes.bin"), name: "notes" }).artifact;
  assert.equal(plain.kind, "file");

  const url = addArtifact({ home, target: "https://example.com:5189/preview?a=1", name: "preview", title: "Preview URL" }).artifact;
  assert.equal(url.kind, "url");
  assert.equal(url.sourceType, "url");
  assert.equal(url.readToken, null);
  assert.equal(artifactToView(url).sandboxPath, null);
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "ftp://example.com/x"]) {
    assert.throws(() => addArtifact({ home, target: bad }), /Unsupported artifact URL scheme/);
  }
  assert.throws(() => addArtifact({ home, target: proto, name: "Bad Name" }), /Invalid artifact --name/);
  assert.throws(() => addArtifact({ home, target: join(root, "missing.html") }), /Artifact target not found/);
  assert.throws(() => addArtifact({ home, target: proto, entry: "../outside-secret.txt" }), /Path traversal|Invalid/);
  assert.throws(() => addArtifact({ home, target: join(root, "notes.bin"), name: "notes2", entry: "x" }), /invalid|entry/i);

  const ordered = listArtifacts(home);
  for (let index = 1; index < ordered.length; index++) {
    assert.ok(ordered[index - 1].updatedAt >= ordered[index].updatedAt, "artifacts sort by updatedAt desc");
  }
  const removed = removeArtifact(home, added.artifact.id);
  assert.equal(removed.id, added.artifact.id);
  assert.equal(listArtifacts(home).some(entry => entry.id === added.artifact.id), false);
  assert.equal(existsSync(join(proto, "index.html")), true, "removing metadata must keep source files");
  assert.throws(() => removeArtifact(home, added.artifact.id), /Artifact not found/);
  assert.ok(ARTIFACT_MAX_FILE_BYTES > 1024 * 1024);
});

test("board artifact CLI and board ask --artifact share workspace validation and JSON output", async t => {
  const { root, home } = fixture(t);
  const proto = join(root, "proto");
  mkdirSync(proto);
  writeFileSync(join(proto, "index.html"), "<h1>Proto</h1>");
  writeFileSync(join(root, "report.md"), "# Report\n");
  const env = cleanEnv(process.env);
  const nodeOnlyEnv = cleanEnv(process.env, { PATH: dirname(process.execPath) });

  const add = runCli([
    "artifact", "add", proto, "--name", "proto", "--title", "Proto artifact", "--scope", "review", "--home", home, "--json",
  ], root, nodeOnlyEnv);
  assert.equal(add.status, 0, add.stderr);
  const addPayload = JSON.parse(add.stdout);
  assert.match(addPayload.id, /^art-/);
  assert.equal(addPayload.name, "proto");
  const protoId = String(addPayload.id);
  assert.equal(addPayload.title, "Proto artifact");
  assert.equal(addPayload.kind, "html");
  assert.equal(addPayload.sourceType, "local");
  assert.equal(addPayload.boardRunning, false);
  assert.equal(addPayload.url, null);
  assert.match(addPayload.sandboxUrl, /^\/a\/[A-Za-z0-9_-]{32}\/$/);
  assert.equal(addPayload.exists, true);

  const addUrl = runCli(["artifact", "add", "https://example.com:5189/", "--name", "dev-url", "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(addUrl.status, 0, addUrl.stderr);
  const urlPayload = JSON.parse(addUrl.stdout);
  assert.equal(urlPayload.kind, "url");
  assert.equal(urlPayload.sourceType, "url");
  assert.equal(urlPayload.sandboxUrl, "https://example.com:5189/");
  assert.equal(urlPayload.boardRunning, false);

  const ls = runCli(["artifact", "ls", "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(ls.status, 0, ls.stderr);
  const listed = JSON.parse(ls.stdout);
  assert.equal(listed.length, 2);
  assert.equal(listed[0].name, "dev-url", "newest updatedAt first");
  assert.equal(listed.every((entry: { exists: boolean }) => entry.exists === true), true);
  const scoped = runCli(["artifact", "ls", "--home", home, "--scope", "review", "--json"], root, nodeOnlyEnv);
  assert.equal(scoped.status, 0, scoped.stderr);
  assert.deepEqual(JSON.parse(scoped.stdout).map((entry: { id: string }) => entry.id), [protoId]);
  writeFileSync(join(root, "report.md"), "# Report updated\n");
  const addReport = runCli(["artifact", "add", join(root, "report.md"), "--name", "report", "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(addReport.status, 0, addReport.stderr);
  const goneFile = join(root, "gone.md");
  writeFileSync(goneFile, "# Gone\n");
  const addGone = runCli(["artifact", "add", goneFile, "--name", "gone", "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(addGone.status, 0, addGone.stderr);
  rmSync(goneFile);
  const lsMissing = runCli(["artifact", "ls", "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(lsMissing.status, 0, lsMissing.stderr);
  const goneListed = JSON.parse(lsMissing.stdout).find((entry: { name: string }) => entry.name === "gone");
  assert.ok(goneListed);
  assert.equal(goneListed.exists, false, "ls reports missing local target");

  const reportId = String(JSON.parse(addReport.stdout).id);
  const ask = runCli([
    "ask", "--home", home, "--title", "Review prototype", "--reply-to", "t-reply",
    "--artifact", protoId, "--artifact", reportId, "--field", "approve:boolean:Approve:required", "--json",
  ], root, nodeOnlyEnv);
  assert.equal(ask.status, 0, ask.stderr);
  const askPayload = JSON.parse(ask.stdout);
  assert.deepEqual(askPayload.item.artifacts, [protoId, reportId]);
  assert.deepEqual(askPayload.artifacts, [protoId, reportId]);

  const specFile = join(root, "ask-spec.json");
  writeFileSync(specFile, JSON.stringify({ title: "Spec ask", artifacts: [protoId], fields: [{ name: "note", type: "text", label: "Note" }] }));
  const specAsk = runCli(["ask", "--home", home, "--spec", specFile, "--json"], root, nodeOnlyEnv);
  assert.equal(specAsk.status, 0, specAsk.stderr);
  assert.deepEqual(JSON.parse(specAsk.stdout).item.artifacts, [protoId]);

  const missing = runCli(["ask", "--home", home, "--title", "Missing", "--artifact", "nope"], root, nodeOnlyEnv);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Artifact not found/);
  const badSpecArtifacts = join(root, "bad-spec.json");
  writeFileSync(badSpecArtifacts, JSON.stringify({ title: "Bad spec", artifacts: "proto" }));
  const badSpec = runCli(["ask", "--home", home, "--spec", badSpecArtifacts], root, nodeOnlyEnv);
  assert.equal(badSpec.status, 1);
  assert.match(badSpec.stderr, /artifacts/);

  const plainAsk = runCli(["ask", "--home", home, "--title", "No artifacts", "--json"], root, nodeOnlyEnv);
  assert.equal(plainAsk.status, 0, plainAsk.stderr);
  const plainItem = JSON.parse(plainAsk.stdout).item;
  assert.equal("artifacts" in plainItem, false, "old cards stay compatible without artifacts field");

  const blocked = runCli(["artifact", "rm", protoId, "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /referenced by 0 task\(s\) and 2 ask\(s\)/);
  const goneId = String(JSON.parse(addGone.stdout).id);
  const rm = runCli(["artifact", "rm", goneId, "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(rm.status, 0, rm.stderr);
  assert.equal(JSON.parse(rm.stdout).removed, true);
  const rmMissing = runCli(["artifact", "rm", goneId, "--home", home], root, nodeOnlyEnv);
  assert.equal(rmMissing.status, 1);
  assert.match(rmMissing.stderr, /Artifact not found/);
  assert.equal(existsSync(proto), true, "CLI rm keeps source directories");

  writeFileSync(goneFile, "# Gone again\n");
  const addAgain = runCli(["artifact", "add", goneFile, "--name", "gone", "--home", home, "--json"], root, nodeOnlyEnv);
  assert.equal(addAgain.status, 0, addAgain.stderr);
  assert.ok(env.BOTS_BOARD_PORT);
});

test("board server serves artifacts behind auth/CSRF, aggregates workspaces and enforces opaque-origin sandbox headers", async t => {
  const { root, home } = fixture(t);
  const proto = join(root, "proto");
  mkdirSync(proto);
  writeFileSync(join(proto, "index.html"), "<!doctype html><link rel=\"stylesheet\" href=\"./styles.css\"><script src=\"./app.js\"></script>");
  writeFileSync(join(proto, "styles.css"), "body { color: rgb(17, 22, 31); }");
  writeFileSync(join(proto, "app.js"), "window.__artifactLoaded = true;");
  const bigFile = join(proto, "big.bin");
  closeSync(openSync(bigFile, "w"));
  const bigFd = openSync(bigFile, "r+");
  ftruncateSync(bigFd, ARTIFACT_MAX_FILE_BYTES + 1);
  closeSync(bigFd);
  writeFileSync(join(root, "secret.txt"), "OUTSIDE_SECRET");
  symlinkSync(join(root, "secret.txt"), join(proto, "escape.txt"));
  const report = join(root, "report.md");
  writeFileSync(report, "# Opaque report\n\nSafe markdown.\n");
  const singleFile = join(root, "single.html");
  writeFileSync(singleFile, "<!doctype html><h1>Single file artifact</h1>");
  const gallery = join(root, "gallery");
  mkdirSync(gallery);
  writeFileSync(join(gallery, "a.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(gallery, "b.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  symlinkSync(join(root, "secret.txt"), join(gallery, "escape.png"));

  const protoArtifact = addArtifact({ home, target: proto, name: "proto", title: "Proto", scope: "review" }).artifact;
  const singleArtifact = addArtifact({ home, target: singleFile, name: "single", title: "Single HTML" }).artifact;
  const reportArtifact = addArtifact({ home, target: report, name: "report", title: "Report" }).artifact;
  const galleryArtifact = addArtifact({ home, target: gallery, name: "gallery", title: "Gallery" }).artifact;
  const extArtifact = addArtifact({ home, target: "https://example.com/preview", name: "ext", title: "External" }).artifact;

  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv(process.env), pollIntervalMs: 120, deliveryIntervalMs: 80,
  });
  const info = await controller.start();
  onBoardCleanup(t, () => controller.stop());
  const base = `http://127.0.0.1:${info.port}`;
  const auth = { Authorization: `Bearer ${info.token}` };

  const unauthorized = await fetch(`${base}/api/artifacts`);
  assert.equal(unauthorized.status, 401);
  const listing = await fetch(`${base}/api/artifacts`, { headers: auth });
  assert.equal(listing.status, 200);
  const listPayload = await listing.json() as { artifacts: Array<Record<string, unknown>> };
  assert.equal(listPayload.artifacts.length, 5);
  const protoView = listPayload.artifacts.find(entry => entry.id === protoArtifact.id)!;
  assert.equal(protoView.workspace, home);
  assert.equal(protoView.kind, "html");
  assert.equal(protoView.exists, true);
  assert.equal("readToken" in protoView, false, "API exposes sandboxPath rather than raw readToken");
  const sandboxBase = String(protoView.sandboxPath);
  assert.match(sandboxBase, /^\/a\/[A-Za-z0-9_-]{32}\/$/);
  const token = sandboxBase.split("/")[2];
  const urlView = listPayload.artifacts.find(entry => entry.id === extArtifact.id)!;
  assert.equal(urlView.sandboxPath, null);
  const singleView = listPayload.artifacts.find(entry => entry.id === singleArtifact.id)!;
  assert.equal(singleView.kind, "html");
  assert.equal(singleView.isDirectory, false);
  assert.match(String(singleView.sandboxPath), /^\/a\/[A-Za-z0-9_-]{32}\/single\.html$/);
  const singleToken = String(singleView.sandboxPath).split("/")[2];
  const singleBare = await rawGet(base, `/a/${singleToken}`);
  assert.equal(singleBare.status, 200);
  assert.equal(String(singleBare.headers["content-type"]).startsWith("text/html"), true);
  assert.match(singleBare.body, /Single file artifact/);
  assertSandboxSecurityHeaders(singleBare.headers, "single file /a/token");
  const singleNamed = await rawGet(base, `/a/${singleToken}/single.html`);
  assert.equal(singleNamed.status, 200);
  assert.equal(String(singleNamed.headers["content-type"]).startsWith("text/html"), true);
  assertSandboxSecurityHeaders(singleNamed.headers, "single file /a/token/basename");
  const singleOther = await rawGet(base, `/a/${singleToken}/other.html`);
  assert.equal(singleOther.status, 404);
  assertSandboxSecurityHeaders(singleOther.headers, "single file other path");

  const entries = await fetch(`${base}/api/artifacts/${encodeURIComponent(galleryArtifact.id)}/entries?home=${encodeURIComponent(home)}`, { headers: auth });
  assert.equal(entries.status, 200);
  const entriesPayload = await entries.json() as { entries: Array<{ path: string }> };
  assert.deepEqual(entriesPayload.entries.map(entry => entry.path).sort(), ["a.png", "b.png"]);
  const textResponse = await fetch(`${base}/api/artifacts/${encodeURIComponent(reportArtifact.id)}/text?home=${encodeURIComponent(home)}`, { headers: auth });
  assert.equal(textResponse.status, 200);
  const textPayload = await textResponse.json() as { content: string; truncated: boolean };
  assert.match(textPayload.content, /Opaque report/);
  assert.equal(textPayload.truncated, false);

  const redirect = await rawGet(base, `/a/${token}`);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.location, `/a/${token}/`);
  assertSandboxSecurityHeaders(redirect.headers, "302 redirect");
  const index = await rawGet(base, `/a/${token}/`);
  assert.equal(index.status, 200);
  assert.equal(String(index.headers["content-type"]).startsWith("text/html"), true);
  assert.match(index.body, /\.\/app\.js/);
  assertSandboxSecurityHeaders(index.headers, "index.html");
  const js = await rawGet(base, `/a/${token}/app.js`);
  assert.equal(js.status, 200);
  assert.equal(String(js.headers["content-type"]).startsWith("text/javascript"), true);
  assertSandboxSecurityHeaders(js.headers, "app.js");
  const css = await rawGet(base, `/a/${token}/styles.css`);
  assert.equal(css.status, 200);
  assert.equal(String(css.headers["content-type"]).startsWith("text/css"), true);
  assertSandboxSecurityHeaders(css.headers, "styles.css");

  const wrongToken = await rawGet(base, `/a/${"A".repeat(32)}/`);
  assert.equal(wrongToken.status, 404);
  assertSandboxSecurityHeaders(wrongToken.headers, "wrong token");
  assert.equal(wrongToken.body.includes(root), false, "error body must not leak host paths");
  for (const attackPath of [
    `/a/${token}/../secret.txt`,
    `/a/${token}/../../secret.txt`,
    `/a/${token}/../../etc/passwd`,
    `/a/${token}/..%2fsecret.txt`,
    `/a/${token}/%2e%2e%2fsecret.txt`,
    `/a/${token}/%2fetc%2fpasswd`,
    `/a/${token}/a%00b`,
    `/a/${token}/escape.txt`,
    `/a/${token}/%2e%2e/secret.txt`,
  ]) {
    const attack = await rawGet(base, attackPath);
    assert.ok([403, 404].includes(attack.status), `${attackPath} -> ${attack.status}`);
    assert.equal(attack.body.includes("OUTSIDE_SECRET"), false, `${attackPath} leaked outside content`);
    assert.equal(attack.body.includes(root), false, `${attackPath} leaked host path`);
    assertSandboxSecurityHeaders(attack.headers, attackPath);
  }
  const postSandbox = await fetch(`${base}/a/${token}/`, { method: "POST" });
  assert.equal(postSandbox.status, 405);
  assertSandboxSecurityHeaders(Object.fromEntries(postSandbox.headers.entries()), "405");
  const missing = await rawGet(base, `/a/${token}/missing.js`);
  assert.equal(missing.status, 404);
  assertSandboxSecurityHeaders(missing.headers, "missing file");
  const oversized = await rawGet(base, `/a/${token}/big.bin`);
  assert.equal(oversized.status, 413);
  assert.equal(oversized.body.includes(root), false);
  assertSandboxSecurityHeaders(oversized.headers, "413 oversized");
  if (process.platform !== "win32" && typeof process.getuid === "function" && process.getuid() !== 0) {
    const artifactsDir = boardPaths(home).dir;
    chmodSync(artifactsDir, 0o000);
    try {
      const unreadable = await rawGet(base, `/a/${token}/`);
      assert.equal(unreadable.status, 500);
      assert.equal(unreadable.body.includes(root), false);
      assertSandboxSecurityHeaders(unreadable.headers, "unexpected store failure");
    } finally {
      chmodSync(artifactsDir, 0o700);
    }
  }

  const secondHome = join(root, "second-home");
  setupHome({ homeDir: secondHome });
  writeFileSync(join(root, "second.md"), "# Second workspace\n");
  const noAuthRegister = await fetch(`${base}/api/workspaces/register`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ home: secondHome }),
  });
  assert.equal(noAuthRegister.status, 401);
  const badOrigin = await fetch(`${base}/api/workspaces/register`, {
    method: "POST", headers: { ...auth, "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ home: secondHome }),
  });
  assert.equal(badOrigin.status, 403);
  assert.equal(existsSync(boardPaths(secondHome).database), false);
  const register = await fetch(`${base}/api/workspaces/register`, {
    method: "POST", headers: { ...auth, "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ home: secondHome }),
  });
  assert.equal(register.status, 200);
  const secondWorkspaceId = createCollaboration({ home: secondHome }).workspace().scope.workspaceId;
  const secondArtifact = addArtifact({
    home, target: join(root, "second.md"), name: "second", title: "Second",
    assetScope: { kind: "workspace", workspaceId: secondWorkspaceId },
  }).artifact;
  assert.equal(existsSync(boardPaths(secondHome).database), false, "second workspace writes belong to the host store");
  const aggregated = await fetch(`${base}/api/artifacts`, { headers: auth }).then(response => response.json()) as {
    artifacts: Array<{ id: string; workspace: string; home: string }>;
  };
  assert.ok(aggregated.artifacts.some(entry => entry.id === protoArtifact.id && entry.workspace === home));
  assert.ok(aggregated.artifacts.some(entry =>
    entry.id === secondArtifact.id && entry.workspace === realpathSync(secondHome) && entry.home === realpathSync(secondHome)));
  const filteredSecond = await fetch(`${base}/api/artifacts?home=${encodeURIComponent(secondHome)}`, { headers: auth })
    .then(response => response.json()) as { artifacts: Array<{ id: string; workspace: string }>; hasMore: boolean; nextCursor: string | null };
  assert.deepEqual(filteredSecond.artifacts.map(entry => entry.id), [secondArtifact.id]);
  assert.equal(filteredSecond.artifacts[0].workspace, realpathSync(secondHome));
  assert.equal(filteredSecond.hasMore, false);
  assert.equal(filteredSecond.nextCursor, null);
  const filteredHome = await fetch(`${base}/api/artifacts?home=${encodeURIComponent(home)}`, { headers: auth })
    .then(response => response.json()) as { artifacts: Array<{ id: string }> };
  assert.equal(filteredHome.artifacts.some(entry => entry.id === secondArtifact.id), false);

  const csrfBad = await fetch(`${base}/api/artifacts/remove`, {
    method: "POST", headers: { ...auth, "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ home, id: reportArtifact.id }),
  });
  assert.equal(csrfBad.status, 403);
  const removed = await fetch(`${base}/api/artifacts/remove`, {
    method: "POST", headers: { ...auth, "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ home, id: reportArtifact.id }),
  });
  assert.equal(removed.status, 200);
  assert.equal(existsSync(report), true, "API remove keeps source file");
  const removedEntry = await fetch(`${base}/api/artifacts`, { headers: auth }).then(response => response.json()) as {
    artifacts: Array<{ id: string }>;
  };
  assert.equal(removedEntry.artifacts.some(entry => entry.id === reportArtifact.id), false);
  const deleteOne = await fetch(`${base}/api/artifacts/${encodeURIComponent(extArtifact.id)}?home=${encodeURIComponent(home)}`, {
    method: "DELETE", headers: { ...auth, Origin: base },
  });
  assert.equal(deleteOne.status, 200);
});

test("SSE streams artifact snapshots with reset/update reasons and CLI add triggers board refresh", async t => {
  const { root, home } = fixture(t);
  const proto = join(root, "proto");
  mkdirSync(proto);
  writeFileSync(join(proto, "index.html"), "<h1>SSE</h1>");
  const protoArtifact = addArtifact({ home, target: proto, name: "proto", title: "Proto" }).artifact;
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv(process.env), pollIntervalMs: 100, deliveryIntervalMs: 80,
  });
  const info = await controller.start();
  const base = `http://127.0.0.1:${info.port}`;
  const abort = new AbortController();
  const response = await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${info.token}` }, signal: abort.signal });
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const frames: Array<{ event: string; data: string; json: Record<string, unknown> }> = [];
  let buffer = "";
  const pump = (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let index: number;
        while ((index = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          let event = "message";
          const data: string[] = [];
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
          }
          if (!data.length) continue;
          const raw = data.join("\n");
          let json: Record<string, unknown> = {};
          try { json = JSON.parse(raw) as Record<string, unknown>; } catch { /* ping/non-json */ }
          frames.push({ event, data: raw, json });
        }
      }
    } catch { /* aborted */ }
  })();
  onBoardCleanup(t, async () => {
    await controller.stop();
    abort.abort();
    await pump;
  });
  const waitForFrame = async (predicate: (frame: { event: string; data: string; json: Record<string, unknown> }) => boolean, label: string) => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const found = frames.find(predicate);
      if (found) return found;
      await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
    }
    throw new Error(`timed out waiting for ${label}; frames=${frames.map(frame => frame.event).join(",")}`);
  };
  const ready = await waitForFrame(frame => frame.event === "ready", "ready");
  assert.equal(ready.json.reason, "reset");
  assert.ok(Array.isArray(ready.json.artifacts));
  const initialArtifacts = await waitForFrame(frame => frame.event === "artifacts" && frame.json.reason === "reset", "artifacts reset");
  assert.ok((initialArtifacts.json.artifacts as Array<{ id: string }>).some(entry => entry.id === protoArtifact.id));

  const report = join(root, "later.md");
  writeFileSync(report, "# Later artifact\n");
  const cliAdd = await runCliAsync([
    "artifact", "add", report, "--name", "later", "--title", "Later", "--home", home, "--json",
  ], home, cleanEnv(process.env, { BOTS_BOARD_PORT: String(info.port), PATH: dirname(process.execPath) }));
  assert.equal(cliAdd.status, 0, cliAdd.stderr);
  const cliPayload = JSON.parse(cliAdd.stdout);
  assert.equal(cliPayload.boardRunning, true);
  assert.equal(cliPayload.name, "later");
  assert.ok(cliPayload.url.endsWith(`#artifact=${encodeURIComponent(cliPayload.id)}`));
  assert.match(cliPayload.url, new RegExp(`token=${encodeURIComponent(info.token)}`));
  const addedEvent = await waitForFrame(
    frame => frame.event === "artifacts" && frame.json.reason === "update" &&
      (frame.json.artifacts as Array<{ id: string }>).some(entry => entry.id === cliPayload.id),
    "artifacts update after CLI add",
  );
  assert.equal(addedEvent.json.reason, "update");

  const second = join(root, "by-poll.md");
  writeFileSync(second, "# Poll detected\n");
  const polledArtifact = addArtifact({ home, target: second, name: "polled", title: "Polled" }).artifact;
  const polledEvent = await waitForFrame(
    frame => frame.event === "artifacts" && frame.json.reason === "update" &&
      (frame.json.artifacts as Array<{ id: string }>).some(entry => entry.id === polledArtifact.id),
    "artifacts update after file change poll",
  );
  assert.equal(polledEvent.json.reason, "update");
});

test("artifact snapshot fence and hash parsing keep newer local state and direct links", () => {
  const state = createSnapshotFenceState();
  const previous = [{ home: "/w", id: "old", updatedAt: "2026-01-01T00:00:00.000Z" }];
  const incoming = [
    { home: "/w", id: "older", updatedAt: "2025-12-31T00:00:00.000Z" },
    { home: "/w", id: "newer", updatedAt: "2026-01-02T00:00:00.000Z" },
  ];
  const accepted = reconcileArtifactsSnapshot(previous, incoming, { state, requestedAt: 10 });
  assert.equal(accepted.accepted, true);
  assert.deepEqual(accepted.artifacts.map(entry => entry.id), ["newer", "older"]);
  const stale = reconcileArtifactsSnapshot(accepted.artifacts, previous, { state: accepted.state, requestedAt: 9 });
  assert.equal(stale.accepted, false);
  assert.deepEqual(stale.artifacts.map(entry => entry.id), ["newer", "older"]);
  const fencedState = { ...accepted.state, lastMutationAt: 20 };
  const fenced = reconcileArtifactsSnapshot(accepted.artifacts, previous, { state: fencedState, requestedAt: 15 });
  assert.equal(fenced.accepted, false);
  assert.equal(parseHashParam("#artifact=proto", "artifact"), "proto");
  assert.equal(parseHashParam("#item=q-1&artifact=proto", "artifact"), "proto");
  assert.equal(parseHashParam("#item=q-1", "artifact"), null);
  assert.equal(parseHashParam("", "artifact"), null);
  assert.equal(artifactHash("proto"), "#artifact=proto");
  assert.equal(parseHashParam(artifactHash("proto"), "artifact"), "proto");
});
