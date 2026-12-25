// Test-only fake `hc` executable used by board tests. It implements the subset of
// ls/get/send/read/kill/rm/run/events that the board server, CLI and launch helpers call.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const script = String.raw`#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const stateFile = process.env.FAKE_HC_STATE;
const logFile = process.env.FAKE_HC_LOG;
const selfName = path.basename(__filename);

function withLock(fn) {
  const lock = stateFile + ".lock";
  const deadline = Date.now() + 3000;
  let fd = null;
  while (Date.now() < deadline) {
    try {
      fd = fs.openSync(lock, "wx");
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      try {
        const stat = fs.statSync(lock);
        if (Date.now() - stat.mtimeMs > 5000) fs.rmSync(lock, { force: true });
      } catch {}
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  if (fd === null) throw new Error("fake hc lock timeout");
  try {
    return fn();
  } finally {
    try { fs.closeSync(fd); } catch {}
    fs.rmSync(lock, { force: true });
  }
}

function readState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (!Array.isArray(parsed.terminals)) parsed.terminals = [];
    if (!Number.isInteger(parsed.seq)) parsed.seq = 9000;
    return parsed;
  } catch {
    return { terminals: [], seq: 9000 };
  }
}

function writeState(state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  const temp = stateFile + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(state, null, 2));
  fs.renameSync(temp, stateFile);
}

function log(entry) {
  if (!logFile) return;
  fs.appendFileSync(logFile, JSON.stringify(entry) + "\n");
}

function die(message, code) {
  process.stderr.write(message + "\n");
  process.exit(code === undefined ? 1 : code);
}

function parseOptions(args) {
  const options = { labels: {}, positional: [], command: [], flags: {} };
  let index = 0;
  for (; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--") {
      options.command = args.slice(index + 1);
      break;
    }
    if (arg === "--label") {
      const pair = args[++index] || "";
      const eq = pair.indexOf("=");
      if (eq > 0) options.labels[pair.slice(0, eq)] = pair.slice(eq + 1);
      continue;
    }
    if (arg.startsWith("--label=")) {
      const pair = arg.slice(8);
      const eq = pair.indexOf("=");
      if (eq > 0) options.labels[pair.slice(0, eq)] = pair.slice(eq + 1);
      continue;
    }
    if (["--name", "--cwd", "--parent", "--port", "--timeout", "--if", "--on", "--output", "--terminal", "--children-of", "--doc"].includes(arg)) {
      options.flags[arg.slice(2)] = args[++index];
      continue;
    }
    if (arg.startsWith("-")) {
      options.flags[arg.replace(/^-+/, "")] = true;
      continue;
    }
    options.positional.push(arg);
  }
  return options;
}

function publicTerminal(terminal, includeLabels) {
  const copy = {};
  for (const key of ["address", "agent", "cwd", "name", "parent", "state", "status", "turn", "where", "exit_code", "reason"]) {
    if (terminal[key] !== undefined) copy[key] = terminal[key];
  }
  if (includeLabels && terminal.labels) copy.labels = terminal.labels;
  return copy;
}

const command = process.argv[2];
const args = process.argv.slice(3);
log({ cmd: command, args: process.argv.slice(2), fake: true });

if (command === "--version" || command === "-V") {
  process.stdout.write("fake-hc 0.0.0\n");
  process.exit(0);
}

if (command === "machine") {
  process.stdout.write(JSON.stringify({ machines: [] }) + "\n");
  process.exit(0);
}

if (command === "ls") {
  const options = parseOptions(args);
  const state = readState();
  let terminals = state.terminals.slice();
  if (!options.flags.all) terminals = terminals.filter(terminal => terminal.state !== "finished");
  for (const [key, value] of Object.entries(options.labels)) {
    terminals = terminals.filter(terminal => terminal.labels && String(terminal.labels[key]) === value);
  }
  process.stdout.write(JSON.stringify({
    hidden_finished: 0,
    machines: [],
    terminals: terminals.map(terminal => publicTerminal(terminal, false)),
  }) + "\n");
  process.exit(0);
}

if (command === "label") {
  const target = args[0];
  const pairs = args.slice(1);
  if (!target || !pairs.length) die("hc label needs terminal and labels");
  withLock(() => {
    const state = readState();
    const terminal = state.terminals.find(item => item.address === target || item.name === target);
    if (!terminal) die("no terminal " + target);
    terminal.labels = terminal.labels && typeof terminal.labels === "object" ? terminal.labels : {};
    for (const pair of pairs) {
      const index = pair.indexOf("=");
      if (index <= 0) die("invalid label " + pair);
      const key = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value === "") delete terminal.labels[key];
      else terminal.labels[key] = value;
    }
    writeState(state);
  });
  log({ cmd: "label", target, pairs });
  process.stdout.write(JSON.stringify({ ok: true }) + "\n");
  process.exit(0);
}

if (command === "get") {
  const id = args.find(arg => !arg.startsWith("-"));
  const state = readState();
  const terminal = state.terminals.find(item => item.address === id || item.name === id);
  if (!terminal) {
    process.stdout.write(JSON.stringify({ error: { kind: "not_found", message: "no terminal " + id } }) + "\n");
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(terminal) + "\n");
  process.exit(0);
}

if (command === "send") {
  const options = parseOptions(args);
  const target = options.positional[0];
  const text = options.positional[1];
  if (!target || text === undefined) die("hc send needs terminal and text");
  const state = readState();
  const terminal = state.terminals.find(item => item.address === target || item.name === target);
  if (!terminal) {
    process.stdout.write(JSON.stringify({ error: { kind: "not_found", message: target + " not found" } }) + "\n");
    process.exit(1);
  }
  const status = terminal.status && typeof terminal.status === "object" ? terminal.status.state : terminal.status;
  if (options.flags.if && status !== options.flags.if) {
    process.stdout.write(JSON.stringify({ error: { kind: "status_mismatch", message: target + " is " + status + ", not " + options.flags.if } }) + "\n");
    process.exit(10);
  }
  if (terminal.state !== "live") {
    process.stdout.write(JSON.stringify({ error: { kind: "not_live", message: target + " is not live" } }) + "\n");
    process.exit(1);
  }
  withLock(() => {
    const next = readState();
    const entry = next.terminals.find(item => item.address === target || item.name === target);
    if (entry) {
      entry.sends = (entry.sends || 0) + 1;
      entry.lastSent = text;
      writeState(next);
    }
  });
  log({ cmd: "send-delivered", target, text });
  process.stdout.write(JSON.stringify({ started: null, status: null, turn: 0 }) + "\n");
  process.exit(0);
}

if (command === "read") {
  const target = args.find(arg => !arg.startsWith("-") && !/^\d+$/.test(arg));
  const state = readState();
  const terminal = state.terminals.find(item => item.address === target || item.name === target);
  const output = terminal && typeof terminal.output === "string" ? terminal.output : "fake output for " + target;
  process.stdout.write(JSON.stringify({ complete: true, how: "history", text: output }) + "\n");
  process.exit(0);
}

if (command === "attach") {
  const target = args.filter(arg => !arg.startsWith("-") && !/^\d+$/.test(arg)).pop();
  if (!target) die("hc attach needs a terminal");
  const state = readState();
  const terminal = state.terminals.find(item => item.address === target || item.name === target);
  if (!terminal) die("no terminal " + target);
  if (terminal.state !== "live") die("terminal " + target + " is not live");
  if (process.env.FAKE_HC_ATTACH_PID_FILE) {
    const pidFile = process.env.FAKE_HC_ATTACH_PID_FILE;
    fs.mkdirSync(path.dirname(pidFile), { recursive: true });
    fs.writeFileSync(pidFile, String(process.pid));
  }
  if (process.env.FAKE_HC_ATTACH_TTY_APP === "1") {
    const ttyInputFile = process.env.FAKE_HC_ATTACH_INPUT_FILE;
    const ttySizeFile = process.env.FAKE_HC_ATTACH_SIZE_FILE;
    if (process.env.FAKE_HC_ATTACH_IGNORE_TERM === "1") process.on("SIGTERM", () => {});
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    if (ttySizeFile) fs.appendFileSync(ttySizeFile, process.stdout.columns + "x" + process.stdout.rows + "\n");
    process.stdin.resume();
    process.stdin.on("data", chunk => {
      if (process.env.FAKE_HC_ATTACH_IGNORE_DETACH !== "1" && chunk.includes(0x1c)) process.exit(0);
      if (ttyInputFile) fs.appendFileSync(ttyInputFile, chunk);
      process.stdout.write("ECHO:" + chunk.toString("utf8"));
    });
    process.on("SIGWINCH", () => {
      if (ttySizeFile) fs.appendFileSync(ttySizeFile, process.stdout.columns + "x" + process.stdout.rows + "\n");
    });
    process.stdout.write("READY\r\n");
    return;
  }
  const chunksRaw = process.env.FAKE_HC_ATTACH_CHUNKS_B64;
  const hold = process.env.FAKE_HC_ATTACH_HOLD === "1";
  if (chunksRaw !== undefined || hold) {
    if (process.env.FAKE_HC_ATTACH_IGNORE_TERM === "1") {
      process.on("SIGTERM", () => {});
    }
    const chunks = (chunksRaw || "").split(",").filter(Boolean).map(entry => Buffer.from(entry, "base64"));
    const delay = Number(process.env.FAKE_HC_ATTACH_CHUNK_DELAY_MS || 0);
    const finish = () => {
      if (hold) {
        setInterval(() => {}, 60000);
        return;
      }
      process.exit(Number(process.env.FAKE_HC_ATTACH_EXIT_CODE || 0));
    };
    let index = 0;
    const writeNext = () => {
      if (index >= chunks.length) {
        if (delay > 0) setTimeout(finish, delay);
        else finish();
        return;
      }
      const chunk = chunks[index++];
      process.stdout.write(chunk, () => {
        if (index < chunks.length) {
          if (delay > 0) setTimeout(writeNext, delay);
          else setImmediate(writeNext);
        } else if (delay > 0) {
          setTimeout(finish, delay);
        } else {
          finish();
        }
      });
    };
    if (chunks.length === 0) {
      if (delay > 0) setTimeout(finish, delay);
      else finish();
    } else {
      writeNext();
    }
  } else if (process.env.FAKE_HC_ATTACH_FINISH === "1") {
    withLock(() => {
      const next = readState();
      const entry = next.terminals.find(item => item.address === target || item.name === target);
      if (entry) {
        entry.state = "finished";
        entry.reason = "exited";
        entry.exit_code = Number(process.env.FAKE_HC_ATTACH_FINISH_EXIT || 1);
        entry.output = process.env.FAKE_HC_ATTACH_FINISH_OUTPUT || ("fake output for " + target);
        writeState(next);
      }
    });
    process.stdout.write(JSON.stringify({ attached: target }) + "\n");
    process.exit(Number(process.env.FAKE_HC_ATTACH_EXIT_CODE || 1));
  } else if (process.env.FAKE_HC_ATTACH_EXIT_CODE !== undefined) {
    process.exit(Number(process.env.FAKE_HC_ATTACH_EXIT_CODE));
  } else {
    process.stdout.write(JSON.stringify({ attached: target }) + "\n");
    process.exit(0);
  }
  return;
}

if (command === "kill") {
  const id = args.find(arg => !arg.startsWith("-"));
  withLock(() => {
    const state = readState();
    const terminal = state.terminals.find(item => item.address === id || item.name === id);
    if (terminal) {
      terminal.state = "finished";
      terminal.reason = "killed";
      terminal.exit_code = 1;
    }
    writeState(state);
  });
  log({ cmd: "kill", id });
  process.stdout.write(JSON.stringify({ ok: true }) + "\n");
  process.exit(0);
}

if (command === "rm") {
  const id = args.find(arg => !arg.startsWith("-"));
  withLock(() => {
    const state = readState();
    const index = state.terminals.findIndex(item => item.address === id || item.name === id);
    if (index >= 0) state.terminals.splice(index, 1);
    writeState(state);
  });
  log({ cmd: "rm", id });
  process.stdout.write(JSON.stringify({ ok: true }) + "\n");
  process.exit(0);
}

if (command === "run") {
  const options = parseOptions(args);
  if (!options.command.length) die("hc run needs a command after --");
  const name = options.flags.name || null;
  if (process.env.FAKE_HC_FAIL_RUN === "1") die("fake hc run failure");
  let outcome;
  try {
    outcome = withLock(() => {
      const state = readState();
      if (name && state.terminals.some(item => item.name === name && item.state === "live")) {
        return { error: "terminal name already in use: " + name };
      }
      state.seq += 1;
      const address = "t" + state.seq;
      const fakeExit = process.env.FAKE_HC_RUN_FAKE_EXIT;
      let terminal;
      if (fakeExit !== undefined && fakeExit !== "") {
        terminal = {
          address,
          name,
          agent: "node",
          cwd: options.flags.cwd || process.cwd(),
          state: "finished",
          status: null,
          turn: 0,
          exit_code: Number(fakeExit),
          pid: null,
          argv: options.command,
          labels: options.labels,
          output: process.env.FAKE_HC_RUN_FAKE_OUTPUT || ("fake output for " + address),
        };
      } else {
        const child = spawn(options.command[0], options.command.slice(1), {
          cwd: options.flags.cwd || process.cwd(),
          detached: true,
          stdio: "ignore",
          env: { ...process.env, HC_TERMINAL_ID: address },
        });
        child.unref();
        terminal = {
          address,
          name,
          agent: "node",
          cwd: options.flags.cwd || process.cwd(),
          state: "live",
          status: null,
          turn: 0,
          exit_code: null,
          pid: child.pid,
          argv: options.command,
          labels: options.labels,
        };
      }
      state.terminals.push(terminal);
      writeState(state);
      return { terminal };
    });
  } catch (error) {
    die(String(error && error.message || error));
  }
  if (outcome.error) die(outcome.error);
  if (options.flags.json || true) {
    process.stdout.write(JSON.stringify({ address: outcome.terminal.address }) + "\n");
  }
  process.exit(0);
}

if (command === "events") {
  const state = readState();
  process.stdout.write(JSON.stringify({ channel: null, seq: 1, terminals: state.terminals.slice() }) + "\n");
  setInterval(() => {}, 60000);
}

if (command === "wait") {
  process.stdout.write(JSON.stringify({ ok: true }) + "\n");
  process.exit(0);
}

die("fake hc: unsupported command " + String(command));
`;

export function installFakeHc(dir) {
  const binDir = join(dir, "fake-hc-bin");
  mkdirSync(binDir, { recursive: true });
  const scriptPath = join(binDir, "hc");
  writeFileSync(scriptPath, script, "utf8");
  if (process.platform !== "win32") chmodSync(scriptPath, 0o755);
  if (process.platform === "win32") {
    writeFileSync(join(binDir, "hc.cmd"), `@echo off\r\nnode "%~dp0hc" %*\r\n`, "utf8");
  }
  const stateFile = join(dir, "fake-hc-state.json");
  const logFile = join(dir, "fake-hc-log.jsonl");
  writeFileSync(stateFile, JSON.stringify({ terminals: [], seq: 9000 }, null, 2), "utf8");
  writeFileSync(logFile, "", "utf8");
  return {
    binDir,
    scriptPath,
    stateFile,
    logFile,
    env(baseEnv = process.env) {
      const env = { ...baseEnv, FAKE_HC_STATE: stateFile, FAKE_HC_LOG: logFile };
      env.PATH = `${binDir}${process.platform === "win32" ? ";" : ":"}${baseEnv.PATH ?? ""}`;
      return env;
    },
    readState() {
      return JSON.parse(readFileSync(stateFile, "utf8"));
    },
    writeState(state) {
      writeFileSync(stateFile, JSON.stringify(state, null, 2), "utf8");
    },
    update(mutator) {
      const state = this.readState();
      mutator(state);
      this.writeState(state);
    },
    logs() {
      return readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
    },
    clearLogs() {
      writeFileSync(logFile, "", "utf8");
    },
  };
}
