import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync, type BigIntStats } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { LocatedSession, SessionFile, SessionHead } from "../types.js";
import { TRANSCRIPT_HEAD_BYTES, TRANSCRIPT_MAX_FILE_BYTES } from "../types/transcript.js";

function readBytes(fd: number, offset: number, length: number): Buffer {
  const bytes = Buffer.allocUnsafe(length);
  let total = 0;
  while (total < length) {
    const count = readSync(fd, bytes, total, length - total, offset + total);
    if (count === 0) throw new Error("Session changed during read");
    total += count;
  }
  return bytes;
}

function readHeader(fd: number, size: number): string {
  const bytes = readBytes(fd, 0, Math.min(size, TRANSCRIPT_HEAD_BYTES));
  const end = size === bytes.length ? size : bytes.lastIndexOf(10) + 1;
  return bytes.toString("utf8", 0, end);
}

function readBody(fd: number, size: number): string {
  if (size <= TRANSCRIPT_MAX_FILE_BYTES) return readBytes(fd, 0, size).toString("utf8");
  // Inspect the preceding byte so a record exactly on the boundary survives.
  const length = TRANSCRIPT_MAX_FILE_BYTES + 1;
  const bytes = readBytes(fd, size - length, length);
  const newline = bytes.indexOf(10);
  return newline < 0 ? "" : bytes.toString("utf8", newline + 1);
}

function fileIdentity(stat: BigIntStats): string {
  return `${stat.dev}:${stat.ino}:${stat.birthtimeNs}`;
}

function fileStamp(stat: BigIntStats): string {
  return `${fileIdentity(stat)}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

function checkedPath(root: string, path: string): BigIntStats | null {
  if (resolve(root) !== root || resolve(path) !== path) return null;
  const rel = relative(root, path);
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  if (realpathSync(root) !== root || realpathSync(path) !== path) return null;
  const stat = lstatSync(path, { bigint: true });
  return stat.isFile() && stat.nlink === 1n ? stat : null;
}

function withSession<T>(
  location: { root: string; path: string; identity: string | null },
  read: (fd: number, info: SessionHead, size: number) => T,
): T | null {
  const { root, path } = location;
  let fd: number | undefined;
  try {
    const before = checkedPath(root, path);
    if (!before) return null;
    const identity = fileIdentity(before);
    if (location.identity !== null && identity !== location.identity) return null;
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd, { bigint: true });
    const size = Number(stat.size);
    if (!stat.isFile() || fileIdentity(stat) !== identity || !Number.isSafeInteger(size)) return null;
    const stamp = fileStamp(stat);
    const head = readHeader(fd, size);
    const result = read(fd, { root, path, identity, stamp, head }, size);
    const after = checkedPath(root, path);
    return after && fileStamp(after) === stamp ? result : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function readSessionHead(root: string, path: string): SessionHead | null {
  return withSession({ root, path, identity: null }, (_, info) => info);
}

export function readSessionFile(session: LocatedSession): SessionFile | null {
  if (!session.identity) return null;
  return withSession(session, (fd, info, size) => ({
    ...info, body: readBody(fd, size), truncated: size > TRANSCRIPT_MAX_FILE_BYTES,
  }));
}
