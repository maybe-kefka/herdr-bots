// Test-only fake `hc` executable used by board tests. It implements the subset of
// ls/get/send/read/kill/rm/run/events plus the framed connect protocol
// (hello, events.subscribe, terminal.attach/get/list/read/kill/rm/interrupt) used by the board server, CLI and launch helpers.
import { chmodSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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
    if (arg === "--json") {
      options.flags.json = true;
      continue;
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

const gate = process.env.FAKE_HC_GATE_DIR && path.join(process.env.FAKE_HC_GATE_DIR, command);
if (gate && fs.existsSync(gate)) {
  log({ cmd: "waiting", command, args, pid: process.pid });
  const deadline = Date.now() + 4000;
  while (fs.existsSync(gate) && Date.now() < deadline) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
  }
  log({ cmd: "released", command, pid: process.pid });
}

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
    terminals: terminals.map(terminal => {
      const summary = publicTerminal(terminal, false);
      if (process.env.FAKE_HC_LS_OMIT_PARENT === "1") delete summary.parent;
      return summary;
    }),
  }) + "\n");
  process.exit(0);
}

if (command === "label") {
  const target = args[0];
  const pairs = args.slice(1);
  if (!target || !pairs.length) die("hc label needs terminal and labels");
  if (process.env.FAKE_HC_LABEL_FAIL === "1") {
    process.stdout.write(JSON.stringify({ error: { kind: "unavailable", message: "simulated label failure" } }) + "\n");
    process.exit(1);
  }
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
  const text = options.positional[1] !== undefined ? options.positional[1] : options.command[0];
  if (!target || text === undefined) die("hc send needs terminal and text");
  const state = readState();
  const terminal = state.terminals.find(item => item.address === target || item.name === target);
  if (!terminal) {
    process.stdout.write(JSON.stringify({ error: { kind: "not_found", message: target + " not found" } }) + "\n");
    process.exit(1);
  }
  const status = terminal.status && typeof terminal.status === "object" ? terminal.status.state : terminal.status;
  if (terminal.draftFile) {
    const deadline = Date.now() + 10000;
    while (fs.existsSync(terminal.draftFile) && Date.now() < deadline) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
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
  if (terminal.dropSendReceipt) process.exit(0);
  process.stdout.write(JSON.stringify({
    started: process.env.FAKE_HC_SEND_STARTED === "1" ? true : null,
    status: null,
    turn: process.env.FAKE_HC_SEND_STARTED === "1" ? 1 : 0,
  }) + "\n");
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

if (command === "connect") {
  if (process.env.FAKE_HC_CONNECT_FAIL === "1") die("fake hc connect unsupported");
  if (process.env.FAKE_HC_CONNECT_IGNORE_TERM === "1") process.on("SIGTERM", () => {});
  if (process.env.FAKE_HC_CONNECT_PID_FILE) {
    const pidFile = process.env.FAKE_HC_CONNECT_PID_FILE;
    fs.mkdirSync(path.dirname(pidFile), { recursive: true });
    fs.writeFileSync(pidFile, String(process.pid));
  }
  const eventsEnabled = process.env.FAKE_HC_CONNECT_EVENTS === "1";
  function fakeEncode(channel, kind, payload) {
    const body = payload ? Buffer.from(payload) : Buffer.alloc(0);
    const frame = Buffer.alloc(9 + body.length);
    frame.writeUInt32LE(channel, 0);
    frame.writeUInt8(kind, 4);
    frame.writeUInt32LE(body.length, 5);
    body.copy(frame, 9);
    return frame;
  }
  function logFrame(channel, kind, payload) {
    log({ cmd: "connect-frame", channel, kind, len: payload ? payload.length : 0, data: payload ? Buffer.from(payload).toString("base64") : "" });
  }
  function writeFrame(channel, kind, payload) {
    process.stdout.write(fakeEncode(channel, kind, payload));
  }
  let rawBuf = Buffer.alloc(0);
  let framed = false;
  let channelZeroText = "";
  let nextChannel = 1;
  const attachments = new Map();
  let eventsSub = null;
  let rmLiveFailedOnce = false;
  let killFinishedReported = false;

  function replyJson(id, result) {
    writeFrame(0, 0, Buffer.from(JSON.stringify({ jsonrpc: "2.0", id, result })));
  }
  function replyError(id, kind, message) {
    writeFrame(0, 0, Buffer.from(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: message || kind, data: { kind } } })));
  }
  function tryReadState() {
    try {
      const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      if (!Array.isArray(parsed.terminals)) parsed.terminals = [];
      if (!Number.isInteger(parsed.seq)) parsed.seq = 9000;
      return parsed;
    } catch {
      return null;
    }
  }
  function findTerminal(state, target) {
    return state.terminals.find(item => item.address === target || item.name === target) || null;
  }
  function snapshotTerminals(state) {
    return state.terminals.filter(item => !item.skipSubscribe).map(item => ({
      ...item,
      labels: item.labels && typeof item.labels === "object" ? { ...item.labels } : {},
      cols: item.cols === undefined ? 80 : item.cols,
      rows: item.rows === undefined ? 24 : item.rows,
      exit_code: item.exit_code === undefined ? null : item.exit_code,
    }));
  }
  function allocateChannel(reserved) {
    if (!eventsEnabled) return 1;
    let channel = nextChannel++;
    while (channel === reserved || attachments.has(channel)) channel = nextChannel++;
    return channel;
  }
  function handleAttach(msg) {
    const params = msg.params || {};
    const target = String(params.terminal || "");
    const state = readState();
    const terminal = findTerminal(state, target);
    const forcedError = process.env.FAKE_HC_CONNECT_ATTACH_ERROR;
    if (forcedError) { replyError(msg.id, forcedError, forcedError); return; }
    if (!terminal) { replyError(msg.id, "not_found", "no terminal " + target); return; }
    if (terminal.state !== "live") { replyError(msg.id, "finished", "terminal " + target + " is finished"); return; }
    const cols = Number.isInteger(params.cols) && params.cols > 0 ? params.cols : 80;
    const rows = Number.isInteger(params.rows) && params.rows > 0 ? params.rows : 24;
    const channel = allocateChannel(eventsSub ? eventsSub.channel : null);
    const originalDims = { cols: terminal.cols || cols, rows: terminal.rows || rows };
    attachments.set(channel, { terminal: terminal.address, originalDims, closedByViewer: false });
    if (params.observe !== true) {
      withLock(() => {
        const next = readState();
        const entry = findTerminal(next, terminal.address);
        if (entry) { entry.cols = cols; entry.rows = rows; writeState(next); }
      });
    }
    log({ cmd: "connect-attach", terminal: terminal.address, channel, cols, rows, observe: params.observe === true });
    const sendAttachReply = () => {
      replyJson(msg.id, {
        automatic_input: true,
        channel,
        resize_notifications: false,
        terminal: { ...terminal, cols, rows },
      });
      const initial = process.env.FAKE_HC_CONNECT_INITIAL;
      if (initial !== undefined) writeFrame(channel, 0, Buffer.from(initial, "utf8"));
    };
    const attachDelay = Number(process.env.FAKE_HC_CONNECT_ATTACH_DELAY_MS || 0);
    if (attachDelay > 0) setTimeout(sendAttachReply, attachDelay);
    else sendAttachReply();
  }
  function handleInterrupt(msg) {
    const params = msg.params || {};
    const target = String(params.terminal || "");
    const state = readState();
    const terminal = findTerminal(state, target);
    if (!terminal) { replyError(msg.id, "not_found", "no terminal " + target); return; }
    if (terminal.state !== "live") { replyError(msg.id, "finished", "terminal " + target + " is finished"); return; }
    const forcedError = process.env.FAKE_HC_CONNECT_INTERRUPT_ERROR;
    if (forcedError) { replyError(msg.id, forcedError, forcedError); return; }
    log({ cmd: "connect-interrupt", terminal: terminal.address, timeout: params.timeout });
    replyJson(msg.id, { key: "ctrl+c", outcome: process.env.FAKE_HC_CONNECT_INTERRUPT_OUTCOME || "stopped" });
  }
  function handleSubscribe(msg) {
    if (!eventsEnabled) {
      replyError(msg.id, "unsupported", "unsupported method: events.subscribe");
      return;
    }
    if (process.env.FAKE_HC_CONNECT_HANG_SUBSCRIBE === "1") return;
    if (process.env.FAKE_HC_CONNECT_EXIT_BEFORE_SUBSCRIBE_REPLY === "1") {
      process.stderr.write("fake subscribe crash\n");
      process.exit(1);
      return;
    }
    const subscribeDelay = Number(process.env.FAKE_HC_CONNECT_SUBSCRIBE_DELAY_MS || 0);
    if (subscribeDelay > 0) {
      setTimeout(() => handleSubscribe(msg), subscribeDelay);
      return;
    }
    const state = readState();
    const channel = process.env.FAKE_HC_CONNECT_EVENTS_CHANNEL === "0" ? 0 : allocateChannel(null);
    const seq = Number.isInteger(state.seq) ? state.seq : 9000;
    const terminals = snapshotTerminals(state);
    const lastByAddress = new Map();
    for (const terminal of terminals) lastByAddress.set(terminal.address, terminal);
    let localSeq = seq;
    const lastMissed = state.missedToken === undefined ? null : state.missedToken;
    const lastStaleToken = state.staleEventToken === undefined ? null : state.staleEventToken;
    const lastInjectToken = state.injectEventToken === undefined ? null : state.injectEventToken;
    const emit = (type, terminal, data, eventSeq) => {
      if (!eventsSub) return;
      writeFrame(eventsSub.channel, 0, Buffer.from(JSON.stringify({
        jsonrpc: "2.0", method: "event", params: { type, terminal, seq: eventSeq, data },
      }) + "\n"));
    };
    eventsSub = {
      channel,
      localSeq,
      lastByAddress,
      lastMissed,
      lastStaleToken,
      lastInjectToken,
      lastPushOutputToken: state.pushOutputToken === undefined ? null : state.pushOutputToken,
      timer: null,
      heartbeatTimer: null,
      emit,
    };
    eventsSub.timer = setInterval(() => {
      if (!eventsSub) return;
      const state = tryReadState();
      if (!state) return;
      const pushOutputToken = state.pushOutputToken === undefined ? null : state.pushOutputToken;
      if (pushOutputToken !== eventsSub.lastPushOutputToken) {
        eventsSub.lastPushOutputToken = pushOutputToken;
        const target = typeof state.pushOutputTerminal === "string" ? state.pushOutputTerminal : "";
        const output = typeof state.pushOutputData === "string" ? state.pushOutputData : "";
        if (output) {
          for (const [channel, attachment] of attachments) {
            if (target && attachment.terminal !== target) continue;
            writeFrame(channel, 0, Buffer.from(output, "utf8"));
          }
        }
      }
      const staleToken = state.staleEventToken === undefined ? null : state.staleEventToken;
      if (staleToken !== eventsSub.lastStaleToken) {
        eventsSub.lastStaleToken = staleToken;
        const rawEvent = state.staleEvent && typeof state.staleEvent === "object" ? state.staleEvent : {};
        const staleSeq = Number.isInteger(state.staleEventSeq) ? state.staleEventSeq : eventsSub.localSeq;
        writeFrame(eventsSub.channel, 0, Buffer.from(JSON.stringify({
          jsonrpc: "2.0",
          method: "event",
          params: {
            type: rawEvent.type || "created",
            terminal: rawEvent.terminal || "t-stale",
            seq: staleSeq,
            data: rawEvent.data && typeof rawEvent.data === "object" ? rawEvent.data : {},
          },
        }) + "\n"));
      }
      const injectToken = state.injectEventToken === undefined ? null : state.injectEventToken;
      if (injectToken !== eventsSub.lastInjectToken) {
        eventsSub.lastInjectToken = injectToken;
        const rawEvent = state.injectEvent && typeof state.injectEvent === "object" ? state.injectEvent : {};
        eventsSub.localSeq += 1;
        eventsSub.emit(rawEvent.type || "labels", rawEvent.terminal || "t-main", rawEvent.data && typeof rawEvent.data === "object" ? rawEvent.data : {}, eventsSub.localSeq);
      }
      const missedToken = state.missedToken === undefined ? null : state.missedToken;
      if (missedToken !== eventsSub.lastMissed) {
        eventsSub.lastMissed = missedToken;
        eventsSub.localSeq += 1;
        eventsSub.lastByAddress = new Map();
        const fresh = snapshotTerminals(state);
        for (const terminal of fresh) eventsSub.lastByAddress.set(terminal.address, terminal);
        writeFrame(eventsSub.channel, 0, Buffer.from(JSON.stringify({
          jsonrpc: "2.0", method: "missed", params: { seq: eventsSub.localSeq, terminals: fresh },
        }) + "\n"));
        return;
      }
      const current = snapshotTerminals(state);
      const seen = new Set();
      for (const terminal of current) {
        const address = terminal.address;
        if (!address) continue;
        seen.add(address);
        const previous = eventsSub.lastByAddress.get(address);
        if (!previous) {
          eventsSub.localSeq += 1;
          eventsSub.emit("created", address, terminal, eventsSub.localSeq);
          eventsSub.lastByAddress.set(address, terminal);
          continue;
        }
        if ((previous.state || "live") !== (terminal.state || "live")) {
          eventsSub.localSeq += 1;
          if ((terminal.state || "live") === "finished") {
            eventsSub.emit("finished", address, {
              exit_code: terminal.exit_code === undefined ? null : terminal.exit_code,
              finished_ms: terminal.finished_ms || Date.now(),
              reason: terminal.reason || "exited",
              signal: terminal.signal === undefined ? null : terminal.signal,
            }, eventsSub.localSeq);
          } else {
            eventsSub.emit("restarted", address, terminal, eventsSub.localSeq);
          }
        }
        const prevStatus = JSON.stringify(previous.status === undefined ? null : previous.status);
        const nextStatus = JSON.stringify(terminal.status === undefined ? null : terminal.status);
        if (prevStatus !== nextStatus) {
          eventsSub.localSeq += 1;
          const payload = terminal.status && typeof terminal.status === "object"
            ? { ...terminal.status }
            : { status: terminal.status === undefined ? null : terminal.status };
          eventsSub.emit("status", address, payload, eventsSub.localSeq);
        }
        if ((previous.turn || 0) !== (terminal.turn || 0)) {
          eventsSub.localSeq += 1;
          eventsSub.emit("turn", address, { turn: terminal.turn || 0 }, eventsSub.localSeq);
        }
        if ((previous.title || "") !== (terminal.title || "")) {
          eventsSub.localSeq += 1;
          eventsSub.emit("title", address, { title: terminal.title || "" }, eventsSub.localSeq);
        }
        if (JSON.stringify(previous.labels || {}) !== JSON.stringify(terminal.labels || {})) {
          eventsSub.localSeq += 1;
          eventsSub.emit("labels", address, { labels: terminal.labels || {} }, eventsSub.localSeq);
        }
        if ((previous.keep ?? false) !== (terminal.keep ?? false)) {
          eventsSub.localSeq += 1;
          eventsSub.emit("keep", address, { keep: terminal.keep ?? false }, eventsSub.localSeq);
        }
        if ((previous.cols ?? 80) !== (terminal.cols ?? 80) || (previous.rows ?? 24) !== (terminal.rows ?? 24)) {
          eventsSub.localSeq += 1;
          eventsSub.emit("size", address, { cols: terminal.cols, rows: terminal.rows }, eventsSub.localSeq);
        }
        eventsSub.lastByAddress.set(address, terminal);
      }
      for (const address of [...eventsSub.lastByAddress.keys()]) {
        if (seen.has(address)) continue;
        eventsSub.localSeq += 1;
        eventsSub.emit("removed", address, {}, eventsSub.localSeq);
        eventsSub.lastByAddress.delete(address);
      }
    }, 35);
    const heartbeatMs = Number(process.env.FAKE_HC_CONNECT_HEARTBEAT_MS || 0);
    if (heartbeatMs > 0) {
      eventsSub.heartbeatTimer = setInterval(() => {
        if (!eventsSub) return;
        writeFrame(eventsSub.channel, 0, Buffer.from(JSON.stringify({ jsonrpc: "2.0", method: "heartbeat", params: {} }) + "\n"));
      }, heartbeatMs);
    }
    if (process.env.FAKE_HC_CONNECT_SUBSCRIBE_IMMEDIATE_EVENT === "1") {
      const immediateSeq = eventsSub.localSeq + 1;
      eventsSub.localSeq = immediateSeq;
      const reply = fakeEncode(0, 0, Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { channel, seq, terminals } })));
      const event = fakeEncode(channel, 0, Buffer.from(JSON.stringify({
        jsonrpc: "2.0",
        method: "event",
        params: {
          type: "created",
          terminal: "t-immediate",
          seq: immediateSeq,
          data: { address: "t-immediate", name: "immediate-one", agent: "pi", cwd: state.terminals[0]?.cwd || process.cwd(), state: "live", cols: 88, rows: 26, labels: {} },
        },
      }) + "\n"));
      process.stdout.write(Buffer.concat([reply, event]));
    } else {
      replyJson(msg.id, { channel, seq, terminals });
    }
  }
  function handleRpcMessage(msg) {
    if (!msg || typeof msg.method !== "string") return;
    const dropMethods = process.env.FAKE_HC_CONNECT_DROP_ON_METHOD;
    if (dropMethods && dropMethods.split(",").map(entry => entry.trim()).includes(msg.method)) {
      process.stderr.write("fake drop on " + msg.method + "\n");
      process.exit(1);
      return;
    }
    if (msg.method === "terminal.attach") { handleAttach(msg); return; }
    if (msg.method === "events.subscribe") { handleSubscribe(msg); return; }
    if (msg.method === "terminal.interrupt") { handleInterrupt(msg); return; }
    if (msg.method === "terminal.get") {
      const params = msg.params || {};
      const forcedGetError = process.env.FAKE_HC_CONNECT_GET_ERROR;
      if (forcedGetError) { replyError(msg.id, forcedGetError, forcedGetError); return; }
      const state = readState();
      const terminal = findTerminal(state, String(params.terminal || ""));
      if (!terminal) { replyError(msg.id, "not_found", "no terminal " + String(params.terminal || "")); return; }
      replyJson(msg.id, terminal);
      return;
    }
    if (msg.method === "terminal.list") {
      const state = readState();
      replyJson(msg.id, { terminals: snapshotTerminals(state), hidden_finished: 0, machines: [] });
      return;
    }
    if (msg.method === "terminal.read") {
      const params = msg.params || {};
      const state = readState();
      const terminal = findTerminal(state, String(params.terminal || ""));
      if (!terminal) { replyError(msg.id, "not_found", "no terminal " + String(params.terminal || "")); return; }
      log({ cmd: "connect-read", terminal: terminal.address, lines: params.lines });
      replyJson(msg.id, {
        text: typeof terminal.output === "string" ? terminal.output : "fake output for " + params.terminal,
        complete: true,
        how: "history",
        why: null,
      });
      return;
    }
    if (msg.method === "terminal.send") {
      const params = msg.params || {};
      const state = readState();
      const terminal = findTerminal(state, String(params.terminal || ""));
      if (!terminal) { replyError(msg.id, "not_found", "no terminal " + String(params.terminal || "")); return; }
      if (terminal.state !== "live") { replyError(msg.id, "finished", "terminal " + terminal.address + " is finished"); return; }
      const text = typeof params.text === "string" ? params.text : "";
      if (!text.trim()) { replyError(msg.id, "invalid_params", "empty text"); return; }
      withLock(() => {
        const next = readState();
        const entry = findTerminal(next, String(params.terminal || ""));
        if (entry) {
          entry.sends = (entry.sends || 0) + 1;
          entry.lastSent = text;
          writeState(next);
        }
      });
      log({ cmd: "connect-send", terminal: terminal.address, text });
      replyJson(msg.id, { started: null, status: null, turn: 0 });
      return;
    }
    if (msg.method === "terminal.kill") {
      const params = msg.params || {};
      let killed = null;
      let finishedError = false;
      withLock(() => {
        const state = readState();
        const terminal = findTerminal(state, String(params.terminal || ""));
        if (!terminal) return;
        const killFinishedAddress = process.env.FAKE_HC_CONNECT_KILL_FINISHED_ADDRESS;
        if (killFinishedAddress === terminal.address && terminal.state === "live" && !killFinishedReported) {
          killFinishedReported = true;
          terminal.state = "finished";
          terminal.reason = "exited";
          terminal.exit_code = 0;
          finishedError = true;
          killed = terminal;
          writeState(state);
          return;
        }
        terminal.state = "finished";
        terminal.reason = "killed";
        terminal.exit_code = 1;
        killed = terminal;
        writeState(state);
      });
      if (!killed) { replyError(msg.id, "not_found", "no terminal " + String(params.terminal || "")); return; }
      log({ cmd: "connect-kill", terminal: killed.address });
      if (finishedError) { replyError(msg.id, "finished", "terminal " + killed.address + " is finished"); return; }
      replyJson(msg.id, killed);
      return;
    }
    if (msg.method === "terminal.rm") {
      const params = msg.params || {};
      let errorKind = null;
      let errorMessage = null;
      let removedAddress = null;
      let raceFailedAddress = null;
      withLock(() => {
        const state = readState();
        const terminal = findTerminal(state, String(params.terminal || ""));
        if (!terminal) { errorKind = "not_found"; return; }
        if (terminal.state === "live") { errorKind = "live"; return; }
        if (process.env.FAKE_HC_CONNECT_RM_FAIL_ADDRESS === terminal.address) {
          errorKind = "invalid_params";
          errorMessage = "simulated rm failure for " + terminal.address;
          return;
        }
        const raceAddress = process.env.FAKE_HC_CONNECT_RM_LIVE_ADDRESS;
        if (!rmLiveFailedOnce && raceAddress === terminal.address) {
          rmLiveFailedOnce = true;
          errorKind = "live";
          raceFailedAddress = terminal.address;
          return;
        }
        removedAddress = terminal.address;
        state.terminals = state.terminals.filter(item => item !== terminal);
        writeState(state);
      });
      if (raceFailedAddress) log({ cmd: "connect-rm-live", terminal: raceFailedAddress });
      if (errorKind) { replyError(msg.id, errorKind, errorMessage || (errorKind === "live" ? "terminal is still live" : errorKind)); return; }
      log({ cmd: "connect-rm", terminal: removedAddress });
      replyJson(msg.id, { removed: removedAddress });
      return;
    }
  }
  function handleFrame(frame) {
    logFrame(frame.channel, frame.kind, frame.payload);
    if (frame.channel === 0 && frame.kind === 0) {
      channelZeroText += frame.payload.toString("utf8");
      while (channelZeroText.length > 0) {
        const nl = channelZeroText.indexOf("\n");
        let candidate = null;
        if (nl >= 0) { candidate = channelZeroText.slice(0, nl); channelZeroText = channelZeroText.slice(nl + 1); }
        else { try { JSON.parse(channelZeroText); candidate = channelZeroText; channelZeroText = ""; } catch { break; } }
        if (candidate !== null && candidate.trim()) {
          try { handleRpcMessage(JSON.parse(candidate)); } catch {}
        }
      }
      return;
    }
    const attachment = attachments.get(frame.channel);
    if (!attachment) return;
    if (frame.kind === 2) {
      if (process.env.FAKE_HC_CONNECT_IGNORE_CLOSE === "1") return;
      attachment.closedByViewer = true;
      const finishClose = () => {
        withLock(() => {
          const state = readState();
          const entry = findTerminal(state, attachment.terminal);
          if (entry && entry.state === "live") { entry.cols = attachment.originalDims.cols; entry.rows = attachment.originalDims.rows; writeState(state); }
        });
        writeFrame(frame.channel, 2, Buffer.alloc(0));
        attachments.delete(frame.channel);
      };
      const closeDelay = Number(process.env.FAKE_HC_CONNECT_CLOSE_DELAY_MS || 0);
      if (closeDelay > 0) setTimeout(finishClose, closeDelay);
      else finishClose();
      return;
    }
    if (frame.kind === 0) {
      if (attachment.closedByViewer) return;
      if (process.env.FAKE_HC_CONNECT_INPUT_FILE) fs.appendFileSync(process.env.FAKE_HC_CONNECT_INPUT_FILE, frame.payload);
      if (process.env.FAKE_HC_CONNECT_ECHO === "1") {
        const out = Buffer.concat([Buffer.from("ECHO:"), frame.payload]);
        writeFrame(frame.channel, 0, out);
      }
      return;
    }
    if (frame.kind === 3 && frame.payload.length >= 4) {
      const cols = frame.payload.readUInt16LE(0);
      const rows = frame.payload.readUInt16LE(2);
      withLock(() => {
        const state = readState();
        const entry = findTerminal(state, attachment.terminal);
        if (entry && entry.state === "live") { entry.cols = cols; entry.rows = rows; writeState(state); }
      });
      if (process.env.FAKE_HC_CONNECT_RESIZE_NOTIFY === "1") {
        const sizePayload = Buffer.alloc(4);
        sizePayload.writeUInt16LE(cols, 0);
        sizePayload.writeUInt16LE(rows, 2);
        writeFrame(frame.channel, 3, sizePayload);
      }
    }
  }
  function pump() {
    while (true) {
      if (!framed) {
        const nl = rawBuf.indexOf(0x0a);
        if (nl < 0) return;
        const line = rawBuf.subarray(0, nl).toString("utf8").trim();
        rawBuf = rawBuf.subarray(nl + 1);
        if (!line) continue;
        let msg = null;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg && msg.method === "hello") {
          if (process.env.FAKE_HC_CONNECT_HANG_HANDSHAKE === "1") continue;
          const canFrame = process.env.FAKE_HC_CONNECT_NO_FRAMED !== "1";
          const methods = ["hello", "terminal.attach"];
          if (eventsEnabled) methods.push("events.subscribe", "terminal.get", "terminal.list", "terminal.read", "terminal.send", "terminal.kill", "terminal.rm", "terminal.interrupt");
          const result = {
            core: { id: "fake-hc", name: "fake" }, features: eventsEnabled ? ["framed", "attach", "events"] : ["framed", "attach"],
            framed: canFrame, generation: 1, keeps_running_after_logout: false,
            methods, version: "0.0.0-fake",
          };
          const helloLine = JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }) + "\n";
          const helloDelay = Number(process.env.FAKE_HC_CONNECT_HELLO_DELAY_MS || 0);
          if (helloDelay > 0) {
            setTimeout(() => {
              process.stdout.write(helloLine);
              if (canFrame) framed = true;
              pump();
            }, helloDelay);
          } else {
            process.stdout.write(helloLine);
            if (canFrame) framed = true;
          }
        }
        continue;
      }
      if (rawBuf.length < 9) return;
      const channel = rawBuf.readUInt32LE(0);
      const kind = rawBuf.readUInt8(4);
      const len = rawBuf.readUInt32LE(5);
      if (rawBuf.length < 9 + len) return;
      const payload = Buffer.from(rawBuf.subarray(9, 9 + len));
      rawBuf = rawBuf.subarray(9 + len);
      handleFrame({ channel, kind, payload });
    }
  }
  process.stdin.on("data", chunk => {
    rawBuf = rawBuf.length ? Buffer.concat([rawBuf, chunk]) : Buffer.from(chunk);
    pump();
  });
  process.stdin.on("end", () => process.exit(0));
  process.stdin.on("error", () => process.exit(0));
  process.stdin.resume();
  return;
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

if (command === "interrupt") {
  const options = parseOptions(args);
  const target = options.positional[0];
  if (!target) die("hc interrupt needs a terminal");
  const state = readState();
  const terminal = state.terminals.find(item => item.address === target || item.name === target);
  if (!terminal) {
    process.stdout.write(JSON.stringify({ error: { kind: "not_found", message: "no terminal " + target } }) + "\n");
    process.exit(1);
  }
  if (terminal.state !== "live") {
    process.stdout.write(JSON.stringify({ error: { kind: "finished", message: "terminal " + target + " is finished" } }) + "\n");
    process.exit(1);
  }
  if (process.env.FAKE_HC_INTERRUPT_FAIL === "1") die("fake hc interrupt failure");
  const forcedKind = process.env.FAKE_HC_INTERRUPT_ERROR;
  if (forcedKind) {
    process.stdout.write(JSON.stringify({ error: { kind: forcedKind, message: forcedKind } }) + "\n");
    process.exit(1);
  }
  log({ cmd: "interrupt", target: terminal.address, timeout: options.flags.timeout });
  process.stdout.write(JSON.stringify({ key: "ctrl+c", outcome: process.env.FAKE_HC_INTERRUPT_OUTCOME || "stopped" }) + "\n");
  process.exit(0);
}

if (command === "kill") {
  const id = args.find(arg => !arg.startsWith("-"));
  let finishedError = false;
  withLock(() => {
    const state = readState();
    const terminal = state.terminals.find(item => item.address === id || item.name === id);
    if (terminal && process.env.FAKE_HC_KILL_FINISHED === "1" && terminal.state === "live") {
      terminal.state = "finished";
      terminal.reason = "exited";
      terminal.exit_code = 0;
      finishedError = true;
      writeState(state);
      return;
    }
    if (terminal && process.env.FAKE_HC_KILL_STAY_LIVE !== "1") {
      terminal.state = "finished";
      terminal.reason = "killed";
      terminal.exit_code = 1;
    }
    writeState(state);
  });
  log({ cmd: "kill", id });
  if (finishedError) {
    const message = "terminal " + id + " is finished";
    if (process.env.FAKE_HC_ERROR_TEXT === "1") {
      process.stderr.write(message + "\n");
    } else {
      const error = process.env.FAKE_HC_ERROR_DATA_KIND === "1"
        ? { message, data: { kind: "finished" } }
        : { kind: "finished", message };
      process.stdout.write(JSON.stringify({ error }) + "\n");
    }
    process.exit(1);
  }
  process.stdout.write(JSON.stringify({ ok: true }) + "\n");
  process.exit(0);
}

if (command === "rm") {
  const id = args.find(arg => !arg.startsWith("-"));
  let error = null;
  withLock(() => {
    const state = readState();
    const index = state.terminals.findIndex(item => item.address === id || item.name === id);
    const terminal = index >= 0 ? state.terminals[index] : null;
    if (terminal && process.env.FAKE_HC_RM_FAIL_ADDRESS === terminal.address) {
      error = { kind: "invalid_params", message: "simulated rm failure for " + terminal.address };
      return;
    }
    if (terminal && process.env.FAKE_HC_RM_LIVE_ALWAYS_ADDRESS === terminal.address) {
      error = { kind: "live", message: "terminal " + terminal.address + " is still live" };
      return;
    }
    const raceAddress = process.env.FAKE_HC_RM_LIVE_ADDRESS;
    if (terminal && !state.fakeRmLiveOnceConsumed && raceAddress === terminal.address) {
      state.fakeRmLiveOnceConsumed = true;
      writeState(state);
      error = { kind: "live", message: "terminal " + terminal.address + " is still live" };
      return;
    }
    if (index >= 0) state.terminals.splice(index, 1);
    writeState(state);
  });
  log({ cmd: "rm", id });
  if (error) {
    if (process.env.FAKE_HC_ERROR_TEXT === "1") {
      process.stderr.write(error.message + "\n");
    } else {
      const payload = process.env.FAKE_HC_ERROR_DATA_KIND === "1"
        ? { error: { message: error.message, data: { kind: error.kind } } }
        : { error };
      process.stdout.write(JSON.stringify(payload) + "\n");
    }
    process.exit(1);
  }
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
        let pid = null;
        if (process.env.FAKE_HC_RUN_SKIP_EXEC !== "1") {
          const child = spawn(options.command[0], options.command.slice(1), {
            cwd: options.flags.cwd || process.cwd(),
            detached: true,
            stdio: "ignore",
            env: { ...process.env, HC_TERMINAL_ID: address },
          });
          child.unref();
          pid = child.pid;
        }
        terminal = {
          address,
          name,
          agent: "node",
          cwd: options.flags.cwd || process.cwd(),
          state: "live",
          status: null,
          turn: 0,
          exit_code: null,
          pid,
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
  process.stdout.write(JSON.stringify(process.env.FAKE_HC_WAIT_IDLE === "1"
    ? { ended: true, status: "idle" }
    : { ok: true }) + "\n");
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
  let tempCounter = 0;
  const withStateLock = (fn) => {
    const lock = `${stateFile}.lock`;
    const deadline = Date.now() + 3000;
    let fd = null;
    while (Date.now() < deadline) {
      try {
        fd = openSync(lock, "wx");
        break;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        try {
          const stat = statSync(lock);
          if (Date.now() - stat.mtimeMs > 5000) rmSync(lock, { force: true });
        } catch { /* lock vanished */ }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
      }
    }
    if (fd === null) throw new Error("fake hc test lock timeout");
    try {
      return fn();
    } finally {
      try { closeSync(fd); } catch { /* closed */ }
      rmSync(lock, { force: true });
    }
  };
  const writeStateAtomic = (state) => {
    tempCounter += 1;
    const temp = `${stateFile}.${process.pid}.${tempCounter}.tmp`;
    writeFileSync(temp, JSON.stringify(state, null, 2), "utf8");
    renameSync(temp, stateFile);
  };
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
      withStateLock(() => writeStateAtomic(state));
    },
    update(mutator) {
      withStateLock(() => {
        const state = this.readState();
        mutator(state);
        writeStateAtomic(state);
      });
    },
    logs() {
      return readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
    },
    clearLogs() {
      writeFileSync(logFile, "", "utf8");
    },
  };
}
