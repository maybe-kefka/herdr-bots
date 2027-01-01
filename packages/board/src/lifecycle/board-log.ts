// 后台 Board 持久错误日志：受控权限、有界轮转、脱敏与启动失败摘要。
import { appendFileSync, chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord } from "@herdr-bots/protocol";
import { boardServicePaths } from "../client/paths.js";

export const BOARD_LOG_FILE_NAME = "board.log";
export const BOARD_LOG_BACKUP_NAME = "board.log.1";
export const BOARD_LOG_LOCK_NAME = "board.log.lock";
export const BOARD_LOG_MAX_BYTES = 256 * 1024;
export const BOARD_LOG_DIGEST_MAX_CHARS = 4000;
export const BOARD_LOG_DIGEST_MAX_LINES = 40;

const REDACTION_REPLACEMENT = "[redacted]";
const REDACTION_RULES: ReadonlyArray<{ source: string; flags: string; replacement: string }> = [
  { source: "Bearer\\s+[A-Za-z0-9._~+/=-]+", flags: "gi", replacement: `Bearer ${REDACTION_REPLACEMENT}` },
  { source: "(\\b(?:authorization|cookie|set-cookie)\\s*[:=]\\s*)[^\\r\\n]+", flags: "gi", replacement: `$1${REDACTION_REPLACEMENT}` },
  { source: "([?&](?:token|access_token|api_key)=)[^&\\s#]+", flags: "gi", replacement: `$1${REDACTION_REPLACEMENT}` },
  { source: "(\\b(?:password|passwd|secret|token|x-api-key|api-key)\\s*[:=]\\s*)[^\\s,;]+", flags: "gi", replacement: `$1${REDACTION_REPLACEMENT}` },
  { source: "(\"(?:token|password|secret|api_key)\"\\s*:\\s*\")[^\"]*(\")", flags: "gi", replacement: `$1${REDACTION_REPLACEMENT}$2` },
  { source: "(BOTS_BOARD_REQUEST_TOKEN\\s*[:=]\\s*)\\S+", flags: "gi", replacement: `$1${REDACTION_REPLACEMENT}` },
];
const COMPILED_RULES = REDACTION_RULES.map(rule => ({
  pattern: new RegExp(rule.source, rule.flags),
  replacement: rule.replacement,
}));
const PRELOAD_SYMBOL = Symbol.for("herdr-bots.board.log.preload");
const LOCK_RETRY_MS = 5;
const LOCK_TIMEOUT_MS = 1000;
const LOCK_STALE_MS = 5000;

export interface BoardLogPaths {
  dir: string;
  file: string;
  backup: string;
  lock: string;
}

export function boardLogPaths(home: string): BoardLogPaths {
  const dir = boardServicePaths(home).dir;
  return {
    dir,
    file: join(dir, BOARD_LOG_FILE_NAME),
    backup: join(dir, BOARD_LOG_BACKUP_NAME),
    lock: join(dir, BOARD_LOG_LOCK_NAME),
  };
}

function waitSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function ensurePrivateDir(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try { chmodSync(dir, 0o700); } catch { /* best-effort on special filesystems */ }
  }
}

function ensurePrivateFileMode(file: string): void {
  if (process.platform === "win32" || !existsSync(file)) return;
  try { chmodSync(file, 0o600); } catch { /* best-effort */ }
}

function stripTerminalControls(text: string): string {
  return text
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ");
}

function logSecrets(home: string): string[] {
  const secrets: string[] = [];
  const serverFile = boardServicePaths(home).serverFile;
  try {
    const parsed: unknown = JSON.parse(readFileSync(serverFile, "utf8"));
    if (isRecord(parsed) && typeof parsed.token === "string" && parsed.token.length >= 6) {
      secrets.push(parsed.token);
    }
  } catch { /* server.json may not exist yet */ }
  for (const key of ["BOTS_BOARD_REQUEST_TOKEN", "BOTS_BOARD_TOKEN"]) {
    const value = process.env[key];
    if (typeof value === "string" && value.length >= 6) secrets.push(value);
  }
  return secrets;
}

export function redactBoardLogText(home: string, input: string): string {
  let text = stripTerminalControls(input);
  const secrets = [...new Set(logSecrets(home))].sort((left, right) => right.length - left.length);
  for (const secret of secrets) {
    text = text.split(secret).join(REDACTION_REPLACEMENT);
  }
  for (const rule of COMPILED_RULES) {
    text = text.replace(rule.pattern, rule.replacement);
  }
  return text;
}

function tailUtf8Bytes(text: string, maxBytes: number): string {
  const buffer = Buffer.from(text, "utf8");
  if (buffer.length <= maxBytes) return text;
  let start = buffer.length - maxBytes;
  while (start < buffer.length && (buffer[start] & 0xc0) === 0x80) start += 1;
  return buffer.subarray(start).toString("utf8");
}

function fileSize(file: string): number {
  try { return statSync(file).size; } catch { return 0; }
}

function acquireLogLock(paths: BoardLogPaths): (() => void) | null {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      const fd = openSync(paths.lock, "wx", 0o600);
      closeSync(fd);
      return () => {
        try { rmSync(paths.lock, { force: true }); } catch { /* lock already released */ }
      };
    } catch (error) {
      if (errorCode(error) !== "EEXIST") return null;
      try {
        if (Date.now() - statSync(paths.lock).mtimeMs > LOCK_STALE_MS) rmSync(paths.lock, { force: true });
      } catch { /* lock vanished or raced */ }
      if (Date.now() >= deadline) return null;
      waitSync(LOCK_RETRY_MS);
    }
  }
}

function truncateOversized(file: string): void {
  try {
    if (fileSize(file) <= BOARD_LOG_MAX_BYTES) return;
    const tail = tailUtf8Bytes(readFileSync(file, "utf8"), BOARD_LOG_MAX_BYTES);
    writeFileSync(file, tail, { encoding: "utf8", mode: 0o600 });
    ensurePrivateFileMode(file);
  } catch { /* treat as unbounded best-effort; next successful write can recover */ }
}

function rotateLog(paths: BoardLogPaths): void {
  if (!existsSync(paths.file)) return;
  try {
    renameSync(paths.file, paths.backup);
  } catch {
    try { rmSync(paths.backup, { force: true }); } catch { /* ignore */ }
    renameSync(paths.file, paths.backup);
  }
  ensurePrivateFileMode(paths.backup);
}

function appendSanitizedFrame(paths: BoardLogPaths, frame: string): void {
  ensurePrivateDir(paths.dir);
  truncateOversized(paths.backup);
  truncateOversized(paths.file);
  const frameBytes = Buffer.byteLength(frame, "utf8");
  if (fileSize(paths.file) > 0 && fileSize(paths.file) + frameBytes > BOARD_LOG_MAX_BYTES) {
    rotateLog(paths);
  }
  const boundedFrame = frameBytes > BOARD_LOG_MAX_BYTES ? tailUtf8Bytes(frame, BOARD_LOG_MAX_BYTES) : frame;
  appendFileSync(paths.file, boundedFrame, { encoding: "utf8", mode: 0o600 });
  ensurePrivateFileMode(paths.file);
}

export function appendBoardLog(home: string, message: string, stage = "board"): void {
  const paths = boardLogPaths(home);
  const body = redactBoardLogText(home, message).trimEnd();
  const frame = `${new Date().toISOString()} [${stage}] ${body}\n`;
  try {
    ensurePrivateDir(paths.dir);
    const release = acquireLogLock(paths);
    try {
      appendSanitizedFrame(paths, frame);
    } finally {
      release?.();
    }
  } catch {
    try {
      ensurePrivateDir(paths.dir);
      appendFileSync(paths.file, tailUtf8Bytes(frame, BOARD_LOG_MAX_BYTES), { encoding: "utf8", mode: 0o600 });
      ensurePrivateFileMode(paths.file);
    } catch { /* logging must never break board lifecycle */ }
  }
}

export function prepareBoardLog(home: string): string {
  const paths = boardLogPaths(home);
  try {
    ensurePrivateDir(paths.dir);
    if (!existsSync(paths.file)) {
      const fd = openSync(paths.file, "a", 0o600);
      closeSync(fd);
    }
    ensurePrivateFileMode(paths.file);
  } catch { /* best-effort; logger retries on write */ }
  return paths.file;
}

export function readBoardLogDigest(
  home: string,
  options: { maxChars?: number; maxLines?: number } = {},
): string {
  const maxChars = options.maxChars ?? BOARD_LOG_DIGEST_MAX_CHARS;
  const maxLines = options.maxLines ?? BOARD_LOG_DIGEST_MAX_LINES;
  const paths = boardLogPaths(home);
  const readTail = (file: string): string => {
    try { return tailUtf8Bytes(readFileSync(file, "utf8"), maxChars * 2); } catch { return ""; }
  };
  const combined = `${readTail(paths.backup)}${readTail(paths.file)}`;
  if (!combined.trim()) return "";
  const redacted = stripTerminalControls(redactBoardLogText(home, combined));
  const lines = redacted.split("\n");
  const tailLines = lines.slice(-maxLines).join("\n").trim();
  return tailLines.length > maxChars ? tailLines.slice(-maxChars) : tailLines;
}

export function boardLogFailureContext(home: string): string {
  const paths = boardLogPaths(home);
  const digest = readBoardLogDigest(home);
  return digest
    ? `\nBoard log (${paths.file}) recent output:\n${digest}`
    : `\nBoard log (${paths.file}): no diagnostic output captured`;
}

export function describeBoardError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? `${error.name}: ${error.message}`;
  if (typeof error === "string") return error;
  try { return JSON.stringify(error) ?? String(error); } catch { return String(error); }
}

export function logBoardError(home: string, stage: string, error: unknown): void {
  appendBoardLog(home, describeBoardError(error), `phase=${stage}`);
}

function preloadedLogFile(): string | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, PRELOAD_SYMBOL);
  return descriptor && typeof descriptor.value === "string" ? descriptor.value : undefined;
}

let captureHome: string | undefined;
let captureInstalled = false;

export function installBoardLogCapture(home: string): void {
  if (preloadedLogFile() !== undefined) return;
  captureHome = home;
  if (captureInstalled) return;
  captureInstalled = true;

  const currentHome = (): string => captureHome ?? home;
  const originalStderrWrite = process.stderr.write.bind(process.stderr);
  const redirectOnly = process.env.BOTS_BOARD_STDERR_FD_LOG === "1";
  function wrappedStderrWrite(
    chunk: string | Uint8Array,
    encoding?: BufferEncoding | ((error?: Error | null) => void),
    callback?: (error?: Error | null) => void,
  ): boolean {
    const encodingName = typeof encoding === "string" ? encoding : "utf8";
    const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString(encodingName);
    if (text) appendBoardLog(currentHome(), text, "stderr");
    if (redirectOnly) {
      const done = typeof encoding === "function" ? encoding : callback;
      if (done) queueMicrotask(() => done(null));
      return true;
    }
    if (typeof encoding === "function") return originalStderrWrite(chunk, encoding);
    if (callback) return originalStderrWrite(chunk, encodingName, callback);
    return originalStderrWrite(chunk);
  }
  Object.defineProperty(process.stderr, "write", { value: wrappedStderrWrite, configurable: true, writable: true });
  process.on("uncaughtException", error => {
    appendBoardLog(currentHome(), `uncaughtException: ${describeBoardError(error)}`, "phase=fatal");
    process.exit(1);
  });
  process.on("unhandledRejection", reason => {
    appendBoardLog(currentHome(), `unhandledRejection: ${describeBoardError(reason)}`, "phase=fatal");
    process.exit(1);
  });
  const signals: ReadonlyArray<readonly [NodeJS.Signals, number]> = [["SIGTERM", 143], ["SIGINT", 130], ["SIGHUP", 129]];
  for (const [signal, exitCode] of signals) {
    process.on(signal, () => {
      appendBoardLog(currentHome(), `received ${signal}`, "phase=signal");
      if (process.listenerCount(signal) <= 1) process.exit(exitCode);
    });
  }
  appendBoardLog(home, `log capture installed (pid=${process.pid})`, "lifecycle");
}

let preloadUrlCache: string | undefined;

function preloadSource(): string {
  const rules = JSON.stringify(REDACTION_RULES.map(rule => [rule.source, rule.flags, rule.replacement]));
  return [
    'import fs from "node:fs";',
    'import path from "node:path";',
    `const MAX=${BOARD_LOG_MAX_BYTES};`,
    `const RULES=${rules};`,
    'const COMPILED=RULES.map(([s,f,r])=>[new RegExp(s,f),r]);',
    'const SYMBOL=Symbol.for("herdr-bots.board.log.preload");',
    'const ARGS=process.argv;',
    'let HOME="";',
    'for(let i=0;i<ARGS.length-1;i+=1){if(ARGS[i]==="--home"){HOME=ARGS[i+1];break}}',
    'if(HOME){',
    'const DIR=path.join(path.resolve(HOME),".herdr-bots","runtime","board");',
    'const FILE=path.join(DIR,"board.log");',
    'const BACKUP=path.join(DIR,"board.log.1");',
    'const LOCK=path.join(DIR,"board.log.lock");',
    'const wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);',
    'const code=e=>e&&typeof e==="object"&&typeof e.code==="string"?e.code:undefined;',
    'const ensureDir=()=>{fs.mkdirSync(DIR,{recursive:true,mode:0o700});if(process.platform!=="win32"){try{fs.chmodSync(DIR,0o700)}catch{}}};',
    'const chmodFile=f=>{if(process.platform==="win32")return;try{if(fs.existsSync(f))fs.chmodSync(f,0o600)}catch{}};',
    'const clamp=(text,max)=>{const b=Buffer.from(text,"utf8");if(b.length<=max)return text;let s=b.length-max;while(s<b.length&&(b[s]&0xc0)===0x80)s+=1;return b.subarray(s).toString("utf8")};',
    'function secrets(){const out=[];try{const p=JSON.parse(fs.readFileSync(path.join(DIR,"server.json"),"utf8"));if(p&&typeof p.token==="string"&&p.token.length>=6)out.push(p.token)}catch{}for(const k of ["BOTS_BOARD_REQUEST_TOKEN","BOTS_BOARD_TOKEN"]){const v=process.env[k];if(typeof v==="string"&&v.length>=6)out.push(v)}return [...new Set(out)].sort((a,b)=>b.length-a.length)}',
    'function redact(input){let text=String(input).replace(/\\u001b\\[[0-9;?]*[ -/]*[@-~]/g,"").replace(/\\u001b\\][^\\u0007]*(?:\\u0007|\\u001b\\\\)/g,"").replace(/\\r\\n?/g,"\\n").replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/g," ");for(const secret of secrets())text=text.split(secret).join("[redacted]");for(const [re,rep] of COMPILED)text=text.replace(re,rep);return text}',
    'function lock(){const deadline=Date.now()+1000;for(;;){try{const fd=fs.openSync(LOCK,"wx",0o600);fs.closeSync(fd);return()=>{try{fs.rmSync(LOCK,{force:true})}catch{}}}catch(error){if(code(error)!=="EEXIST")return null;try{if(Date.now()-fs.statSync(LOCK).mtimeMs>5000)fs.rmSync(LOCK,{force:true})}catch{}if(Date.now()>=deadline)return null;wait(5)}}}',
    'const size=f=>{try{return fs.statSync(f).size}catch{return 0}};',
    'function truncate(f){try{if(size(f)<=MAX)return;fs.writeFileSync(f,clamp(fs.readFileSync(f,"utf8"),MAX),{encoding:"utf8",mode:0o600});chmodFile(f)}catch{}}',
    'function rotate(){if(!fs.existsSync(FILE))return;try{fs.renameSync(FILE,BACKUP)}catch{try{fs.rmSync(BACKUP,{force:true})}catch{}fs.renameSync(FILE,BACKUP)}chmodFile(BACKUP)}',
    'function appendFrame(frame){ensureDir();truncate(BACKUP);truncate(FILE);const bytes=Buffer.byteLength(frame,"utf8");if(size(FILE)>0&&size(FILE)+bytes>MAX)rotate();const bounded=bytes>MAX?clamp(frame,MAX):frame;fs.appendFileSync(FILE,bounded,{encoding:"utf8",mode:0o600});chmodFile(FILE)}',
    'function writeLine(stage,text){const frame=new Date().toISOString()+" ["+stage+"] "+redact(text).trimEnd()+"\\n";try{ensureDir();const release=lock();try{appendFrame(frame)}finally{if(release)release()}}catch{try{ensureDir();fs.appendFileSync(FILE,clamp(frame,MAX),{encoding:"utf8",mode:0o600});chmodFile(FILE)}catch{}}}',
    'const describe=error=>error instanceof Error?(error.stack||(error.name+": "+error.message)):typeof error==="string"?error:(()=>{try{return JSON.stringify(error)??String(error)}catch{return String(error)}})();',
    'Object.defineProperty(globalThis,SYMBOL,{value:FILE,configurable:true});',
    'const redirectOnly=process.env.BOTS_BOARD_STDERR_FD_LOG==="1";',
    'const originalWrite=process.stderr.write.bind(process.stderr);',
    'const wrappedWrite=function(chunk,encoding,callback){const done=typeof encoding==="function"?encoding:callback;const enc=typeof encoding==="string"?encoding:"utf8";const text=typeof chunk==="string"?chunk:Buffer.isBuffer(chunk)?chunk.toString(enc):chunk instanceof Uint8Array?Buffer.from(chunk).toString(enc):String(chunk);if(text)writeLine("stderr",text);if(redirectOnly){if(typeof done==="function")queueMicrotask(()=>done(null));return true}if(typeof encoding==="function")return originalWrite(chunk,encoding);if(typeof callback==="function")return originalWrite(chunk,enc,callback);return originalWrite(chunk)};',
    'Object.defineProperty(process.stderr,"write",{value:wrappedWrite,configurable:true,writable:true});',
    'process.on("uncaughtException",error=>{writeLine("phase=fatal","uncaughtException: "+describe(error));process.exit(1)});',
    'process.on("unhandledRejection",reason=>{writeLine("phase=fatal","unhandledRejection: "+describe(reason));process.exit(1)});',
    'for(const [signal,exitCode] of [["SIGTERM",143],["SIGINT",130],["SIGHUP",129]]){process.on(signal,()=>{writeLine("phase=signal","received "+signal);if(process.listenerCount(signal)<=1)process.exit(exitCode)})}',
    'writeLine("lifecycle","preload capture installed (pid="+process.pid+")");',
    '}',
  ].join("");
}

export function boardLogPreloadUrl(): string {
  if (!preloadUrlCache) {
    preloadUrlCache = `data:text/javascript;base64,${Buffer.from(preloadSource(), "utf8").toString("base64")}`;
  }
  return preloadUrlCache;
}
