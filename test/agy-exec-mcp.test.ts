import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";
import { cleanInheritedEnv } from "./support/isolated-env.mjs";
import { withTempRoot } from "./support/temp-root.ts";

const MCP_SCRIPT = join(PACKAGE_ROOT, "assets", "core", "agy-exec-mcp.mjs");

const SHIM_SOURCE = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const bin = process.argv[1].split(/[\\\\/]/).pop().replace(/\\.cmd$/, "");
const env = {};
for (const [key, value] of Object.entries(process.env)) {
  if (/^BOTS_/.test(key) || /^HC_/.test(key) || key === "HERDR_BOTS_HOME") env[key] = value;
}
fs.appendFileSync(process.env.FAKE_MCP_SHIM_LOG, JSON.stringify({ bin, argv: args, env }) + "\\n");
if (args.includes("hang")) {
  process.stdout.write("partial-before-timeout\\n");
  setInterval(() => {}, 1000);
} else if (args.includes("fail")) {
  process.stderr.write("boom\\n");
  process.exit(3);
} else {
  process.stdout.write(JSON.stringify({ bin, argv: args }) + "\\n");
}
`;

type ShimEntry = { bin: string; argv: string[]; env: Record<string, string> };

type Fixture = {
  root: string;
  home: string;
  work: string;
  contextPath: string;
  env: NodeJS.ProcessEnv;
  fakeHc: ReturnType<typeof installFakeHc>;
  shimLogs: () => ShimEntry[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function baseEnv(extra: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  cleanInheritedEnv(env);
  for (const key of Object.keys(env)) {
    if (/^HC_/.test(key) || key.startsWith("FAKE_MCP_") || key.startsWith("FAKE_HC_")) delete env[key];
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function writeShim(binDir: string, name: string): void {
  mkdirSync(binDir, { recursive: true });
  const scriptPath = join(binDir, name);
  writeFileSync(scriptPath, SHIM_SOURCE, "utf8");
  if (process.platform !== "win32") chmodSync(scriptPath, 0o755);
  else writeFileSync(join(binDir, `${name}.cmd`), `@echo off\r\nnode "%~dp0${name}" %*\r\n`, "utf8");
}

function readShimLogs(logPath: string): ShimEntry[] {
  return readFileSync(logPath, "utf8").split(/\r?\n/).filter(Boolean).map(line => {
    const value: unknown = JSON.parse(line);
    if (!isRecord(value) || typeof value.bin !== "string" || !Array.isArray(value.argv) || !isRecord(value.env)) {
      return { bin: "", argv: [], env: {} };
    }
    const argv = value.argv.filter((item): item is string => typeof item === "string");
    const env: Record<string, string> = {};
    for (const [key, item] of Object.entries(value.env)) if (typeof item === "string") env[key] = item;
    return { bin: value.bin, argv, env };
  });
}

function createFixture(
  root: string,
  context: Record<string, unknown>,
  options: { path?: string; serverEnv?: Record<string, string | undefined> } = {},
): Fixture {
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(home, { recursive: true });
  mkdirSync(work, { recursive: true });
  const binDir = join(root, "bin");
  const logPath = join(root, "shim-log.jsonl");
  writeFileSync(logPath, "", "utf8");
  writeShim(binDir, "bots");
  writeShim(binDir, "board");
  const fakeHc = installFakeHc(root);
  const contextDir = join(root, ".agents");
  mkdirSync(contextDir, { recursive: true });
  const contextPath = join(contextDir, "session-context.json");
  writeFileSync(contextPath, JSON.stringify({
    bot: "worker", role: "developer", team: "iteration", mode: "ro", spawn: "true", home, boardEnabled: false, ...context,
  }, null, 2));
  const systemPath = process.env.PATH ?? "";
  const pathValue = options.path ?? [binDir, fakeHc.binDir, systemPath].join(delimiter);
  const env = fakeHc.env(baseEnv({ FAKE_MCP_SHIM_LOG: logPath, TMPDIR: "/var/tmp", ...options.serverEnv }));
  env.PATH = pathValue;
  return { root, home, work, contextPath, env, fakeHc, shimLogs: () => readShimLogs(logPath) };
}

type McpMessage = Record<string, unknown>;
type Waiter = { predicate: (message: McpMessage) => boolean; resolve: (message: McpMessage) => void };

type McpClient = {
  messages: McpMessage[];
  invalidLines: string[];
  request: (id: number, method: string, params?: Record<string, unknown>) => Promise<McpMessage>;
  call: (method: string, params?: Record<string, unknown>) => Promise<McpMessage>;
  write: (line: string) => void;
  waitFor: (predicate: (message: McpMessage) => boolean, timeoutMs?: number) => Promise<McpMessage>;
  close: () => Promise<void>;
};

function startMcp(fixture: Fixture): McpClient {
  const child = spawn(process.execPath, [MCP_SCRIPT, "--context", fixture.contextPath], {
    cwd: fixture.root, env: fixture.env, stdio: ["pipe", "pipe", "pipe"],
  });
  const messages: McpMessage[] = [];
  const invalidLines: string[] = [];
  const waiters: Waiter[] = [];
  let buffer = "";
  let stderr = "";
  let exited = false;
  let nextId = 1;
  const deliver = (message: McpMessage) => {
    messages.push(message);
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index];
      if (waiter.predicate(message)) { waiters.splice(index, 1); waiter.resolve(message); }
    }
  };
  child.stderr.on("data", chunk => { stderr += String(chunk); });
  child.stdout.on("data", chunk => {
    buffer += String(chunk);
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline === -1) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(line); } catch { invalidLines.push(line); continue; }
      if (isRecord(parsed)) deliver(parsed);
      else invalidLines.push(line);
    }
  });
  child.on("exit", () => { exited = true; });
  const waitFor = (predicate: (message: McpMessage) => boolean, timeoutMs = 10000) => {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    if (exited) return Promise.reject(new Error(`MCP server exited early: ${stderr}`));
    return new Promise<McpMessage>((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => { rejectPromise(new Error(`Timed out waiting for MCP message; stderr=${stderr}`)); }, timeoutMs);
      waiters.push({ predicate, resolve: message => { clearTimeout(timer); resolvePromise(message); } });
    });
  };
  const write = (line: string) => { child.stdin.write(`${line}\n`); };
  const request = (id: number, method: string, params?: Record<string, unknown>) => {
    const payload: Record<string, unknown> = { jsonrpc: "2.0", id, method };
    if (params !== undefined) payload.params = params;
    write(JSON.stringify(payload));
    return waitFor(message => message.id === id);
  };
  const close = () => new Promise<void>(resolvePromise => {
    if (exited) { resolvePromise(); return; }
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolvePromise(); }, 2000);
    child.once("exit", () => { clearTimeout(timer); resolvePromise(); });
    child.stdin.end();
  });
  return {
    messages, invalidLines, request, write, close,
    call: (method, params) => request(nextId++, method, params),
    waitFor,
  };
}

async function withMcp(fixture: Fixture, run: (client: McpClient) => Promise<void>): Promise<void> {
  const client = startMcp(fixture);
  try { await run(client); } finally { await client.close(); }
}

function errorOf(response: McpMessage): { code: number; message: string } {
  const error = response.error;
  if (!isRecord(error) || typeof error.code !== "number" || typeof error.message !== "string") {
    throw new Error(`Expected JSON-RPC error, got ${JSON.stringify(response)}`);
  }
  return { code: error.code, message: error.message };
}

function toolResult(response: McpMessage): { isError: boolean; text: string } {
  const result = isRecord(response.result) ? response.result : {};
  const content: unknown[] = Array.isArray(result.content) ? result.content : [];
  const first = content[0];
  const text = isRecord(first) && typeof first.text === "string" ? first.text : "";
  return { isError: result.isError === true, text };
}

async function callTool(client: McpClient, name: string, args: Record<string, unknown>) {
  return toolResult(await client.call("tools/call", { name, arguments: args }));
}

function toolsFrom(response: McpMessage): Record<string, unknown>[] {
  const result = response.result;
  if (!isRecord(result) || !Array.isArray(result.tools)) throw new Error("tools/list missing tools");
  return result.tools.filter(isRecord);
}

function schemaProperty(tool: Record<string, unknown> | undefined, name: string): Record<string, unknown> {
  const schema = isRecord(tool?.inputSchema) ? tool.inputSchema : {};
  const properties = isRecord(schema.properties) ? schema.properties : {};
  return isRecord(properties[name]) ? properties[name] : {};
}

test("agy-exec-mcp handshake, tools/list and JSON-RPC errors", async () => {
  await withTempRoot("hb-agy-mcp-proto-", async root => {
    const fixture = createFixture(root, { boardEnabled: true });
    await withMcp(fixture, async client => {
      const discover = await client.call("server/discover", {});
      const discoverResult = discover.result;
      assert.ok(isRecord(discoverResult));
      assert.equal(isRecord(discoverResult.serverInfo) ? discoverResult.serverInfo.name : null, "herdr-bots-exec");
      const init = await client.call("initialize", {
        protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" },
      });
      const initResult = init.result;
      assert.ok(isRecord(initResult));
      assert.equal(initResult.protocolVersion, "2025-06-18");
      assert.ok(isRecord(initResult.capabilities) && isRecord(initResult.capabilities.tools));

      client.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
      client.write("");
      const list = await client.call("tools/list", {});
      const tools = toolsFrom(list);
      assert.deepEqual(tools.map(tool => tool.name), ["bots_exec", "bots_exec_manage", "herdr_cli"]);
      const herdr = tools.find(tool => tool.name === "herdr_cli");
      assert.deepEqual(schemaProperty(herdr, "bin").enum, ["bots", "board", "hc"]);
      assert.equal(schemaProperty(herdr, "timeoutSec").maximum, 60);
      assert.deepEqual(client.messages.map(message => message.id), [1, 2, 3]);

      client.write("{bad json");
      const parseError = await client.waitFor(message => message.id === null && isRecord(message.error));
      assert.equal(errorOf(parseError).code, -32700);
      assert.equal(errorOf(await client.call("missing/method", {})).code, -32601);
      assert.equal(errorOf(await client.call("tools/call", { name: "nope", arguments: {} })).code, -32602);
      assert.equal(errorOf(await client.call("tools/call", { name: "bots_exec", arguments: {} })).code, -32602);
      assert.equal(errorOf(await client.call("tools/call", {
        name: "bots_exec_manage", arguments: { action: "bogus" },
      })).code, -32602);
      assert.equal(errorOf(await client.call("tools/call", {
        name: "herdr_cli", arguments: { bin: "sh", args: ["-c", "true"] },
      })).code, -32602);
      client.write(JSON.stringify({ jsonrpc: "2.0", id: 900 }));
      assert.equal(errorOf(await client.waitFor(message => message.id === 900)).code, -32600);
      assert.deepEqual(client.invalidLines, []);
    });
  });
});

test("agy-exec-mcp hides and rejects board without session Board permission", async () => {
  await withTempRoot("hb-agy-mcp-board-", async root => {
    const noPermission = createFixture(join(root, "no-permission"), { boardEnabled: false });
    await withMcp(noPermission, async client => {
      const tools = toolsFrom(await client.call("tools/list", {}));
      const herdr = tools.find(tool => tool.name === "herdr_cli");
      assert.deepEqual(schemaProperty(herdr, "bin").enum, ["bots", "hc"]);
      assert.equal(JSON.stringify(herdr).toLowerCase().includes("board"), false);
      const rejected = await callTool(client, "herdr_cli", { bin: "board", args: ["--version"] });
      assert.equal(rejected.isError, true);
      assert.match(rejected.text, /board/i);
      assert.equal(noPermission.shimLogs().length, 0);
    });
    const noPath = join(root, "empty-bin");
    mkdirSync(noPath, { recursive: true });
    const missingBinary = createFixture(join(root, "missing-board"), { boardEnabled: true }, { path: noPath });
    await withMcp(missingBinary, async client => {
      const tools = toolsFrom(await client.call("tools/list", {}));
      const herdr = tools.find(tool => tool.name === "herdr_cli");
      assert.deepEqual(schemaProperty(herdr, "bin").enum, ["bots", "hc"]);
      const rejected = await callTool(client, "herdr_cli", { bin: "board", args: ["--version"] });
      assert.equal(rejected.isError, true);
      assert.match(rejected.text, /board/i);
    });
  });
});

test("agy-exec-mcp bots_exec builds managed bots exec invocations", async () => {
  await withTempRoot("hb-agy-mcp-exec-", async root => {
    const fixture = createFixture(root, { mode: "ro", boardEnabled: false }, { serverEnv: { BOTS_CURRENT_MODE: "rw" } });
    await withMcp(fixture, async client => {
      const full = await callTool(client, "bots_exec", {
        argv: ["npm", "test", "a b"], name: "build", cwd: fixture.work, scope: "s1",
        wait: true, timeoutSec: 12, hintIntervalSec: 45,
      });
      assert.equal(full.isError, false);
      assert.match(full.text, /"bin":"bots"/);
      const logs = fixture.shimLogs();
      assert.deepEqual(logs[0].argv, [
        "exec", "--name", "build", "--cwd", fixture.work, "--scope", "s1",
        "--wait", "--timeout", "12", "--hint-interval", "45", "--", "npm", "test", "a b",
      ]);
      assert.equal(logs[0].env.BOTS_CURRENT_MODE, "ro");
      assert.equal(logs[0].env.BOTS_CURRENT_BOT, "worker");
      assert.equal(logs[0].env.BOTS_CURRENT_TEAM, "iteration");
      assert.equal(logs[0].env.BOTS_CURRENT_ROLE, "developer");
      assert.equal(logs[0].env.HERDR_BOTS_HOME, fixture.home);

      const wrapped = await callTool(client, "bots_exec", { command: "echo hi", wait: false });
      assert.equal(wrapped.isError, false);
      const shell = process.platform === "win32" ? ["cmd", "/c", "echo hi"] : ["bash", "-lc", "echo hi"];
      assert.deepEqual(fixture.shimLogs()[1].argv, ["exec", "--", ...shell]);

      const plain = await callTool(client, "bots_exec", { argv: ["node", "-e", "console.log(1)"] });
      assert.equal(plain.isError, false);
      assert.deepEqual(fixture.shimLogs()[2].argv, ["exec", "--", "node", "-e", "console.log(1)"]);
      assert.equal(fixture.shimLogs().length, 3);
    });
  });
});

test("agy-exec-mcp bots_exec rejects bare hc run private CLIs", async () => {
  await withTempRoot("hb-agy-mcp-bare-", async root => {
    const fixture = createFixture(root, { boardEnabled: false });
    await withMcp(fixture, async client => {
      const argvCases = [
        ["hc", "run", "--", "pi"],
        ["env", "FOO=1", "/usr/bin/hc", "run", "--bg", "agy"],
        ["bash", "-c", "hc run -- codex"],
      ];
      for (const argv of argvCases) {
        const result = await callTool(client, "bots_exec", { argv });
        assert.equal(result.isError, true, JSON.stringify(argv));
        assert.match(result.text, /hc run/);
        assert.match(result.text, /pi\|agy\|codex/);
      }
      for (const command of [
        "hc run --bg -- pi --model x",
        "cd /tmp && env FOO=1 hc run -- ./agy",
        "bash -c 'hc run -- codex'",
      ]) {
        const result = await callTool(client, "bots_exec", { command });
        assert.equal(result.isError, true, command);
        assert.match(result.text, /hc run/);
      }
      assert.equal(fixture.shimLogs().length, 0);
      const allowedArgv = await callTool(client, "bots_exec", { argv: ["hc", "run", "--", "npm", "test"] });
      assert.equal(allowedArgv.isError, false);
      const allowedCommand = await callTool(client, "bots_exec", { command: "echo \"hc run -- pi\"" });
      assert.equal(allowedCommand.isError, false);
      assert.equal(fixture.shimLogs().length, 2);
    });
  });
});

test("agy-exec-mcp bots_exec_manage validates arguments and delegates", async () => {
  await withTempRoot("hb-agy-mcp-manage-", async root => {
    const fixture = createFixture(root, { boardEnabled: false });
    await withMcp(fixture, async client => {
      const calls: Array<[Record<string, unknown>, string[]]> = [
        [{ action: "ls", all: true, json: true }, ["exec", "ls", "--all", "--json"]],
        [{ action: "log", jobId: "j1", tail: 20 }, ["exec", "log", "j1", "--tail", "20"]],
        [{ action: "stop", jobId: "j1", json: true }, ["exec", "stop", "j1", "--json"]],
        [{ action: "hint", jobId: "j1", interval: 0 }, ["exec", "hint", "j1", "--interval", "0"]],
      ];
      for (const [args, expected] of calls) {
        const result = await callTool(client, "bots_exec_manage", args);
        assert.equal(result.isError, false, JSON.stringify(args));
        assert.deepEqual(fixture.shimLogs().at(-1)?.argv, expected);
      }
      assert.equal(fixture.shimLogs().length, calls.length);

      const invalid: Record<string, unknown>[] = [
        {}, { action: "bogus" }, { action: "log" }, { action: "log", jobId: "--home" },
        { action: "log", jobId: "a/../b" }, { action: "log", jobId: "j1", tail: -1 },
        { action: "log", jobId: "j1", tail: 1.5 }, { action: "log", jobId: "j1", tail: "5" },
        { action: "stop", jobId: "j1", tail: 5 }, { action: "hint", jobId: "j1" },
        { action: "hint", jobId: "j1", interval: -1 }, { action: "hint", jobId: "j1", interval: "30" },
        { action: "ls", all: "yes" },
      ];
      for (const args of invalid) {
        const response = await client.call("tools/call", { name: "bots_exec_manage", arguments: args });
        assert.equal(errorOf(response).code, -32602, JSON.stringify(args));
      }
      assert.equal(fixture.shimLogs().length, calls.length);

      const failed = await callTool(client, "bots_exec_manage", { action: "stop", jobId: "fail" });
      assert.equal(failed.isError, true);
      assert.match(failed.text, /exit 3/);
      assert.match(failed.text, /boom/);
    });
  });
});

test("agy-exec-mcp herdr_cli enforces boundaries, timeout and session env", async () => {
  await withTempRoot("hb-agy-mcp-cli-", async root => {
    const fixture = createFixture(root, { mode: "ro", boardEnabled: true });
    await withMcp(fixture, async client => {
      const blockedBots = await callTool(client, "herdr_cli", { bin: "bots", args: ["exec", "--", "echo", "hi"] });
      assert.equal(blockedBots.isError, true);
      assert.match(blockedBots.text, /bots_exec/);
      assert.match(blockedBots.text, /bots_exec_manage/);
      const blockedWait = await callTool(client, "herdr_cli", { bin: "hc", args: ["wait", "t1"] });
      assert.equal(blockedWait.isError, true);
      assert.match(blockedWait.text, /hc wait/);
      for (const args of [["run", "--bg", "--", "pi"], ["run", "agy"]]) {
        const blockedRun = await callTool(client, "herdr_cli", { bin: "hc", args });
        assert.equal(blockedRun.isError, true, JSON.stringify(args));
        assert.match(blockedRun.text, /hc run/);
      }
      assert.equal(fixture.shimLogs().length, 0);
      assert.equal(fixture.fakeHc.logs().length, 0);

      const hcList = await callTool(client, "herdr_cli", { bin: "hc", args: ["ls", "--json"] });
      assert.equal(hcList.isError, false);
      assert.match(hcList.text, /"terminals"/);
      assert.equal(fixture.fakeHc.logs().at(-1)?.cmd, "ls");

      const board = await callTool(client, "herdr_cli", { bin: "board", args: ["--version"] });
      assert.equal(board.isError, false);
      const boardLog = fixture.shimLogs().at(-1);
      assert.equal(boardLog?.bin, "board");
      assert.deepEqual(boardLog?.argv, ["--version"]);
      assert.equal(boardLog?.env.BOTS_CURRENT_MODE, "ro");
      assert.equal(boardLog?.env.BOTS_CURRENT_BOT, "worker");
      assert.equal(boardLog?.env.HERDR_BOTS_HOME, fixture.home);

      const startedAt = Date.now();
      const timedOut = await callTool(client, "herdr_cli", { bin: "bots", args: ["hang"], timeoutSec: 0.2 });
      assert.ok(Date.now() - startedAt < 5000);
      assert.equal(timedOut.isError, true);
      assert.match(timedOut.text, /timed out/);
      assert.match(timedOut.text, /partial-before-timeout/);

      for (const timeoutSec of [0, -1, "5"]) {
        const response = await client.call("tools/call", {
          name: "herdr_cli", arguments: { bin: "hc", args: [], timeoutSec },
        });
        assert.equal(errorOf(response).code, -32602, String(timeoutSec));
      }
    });
  });
});
