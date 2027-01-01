import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// fast-check and other non-TestContext callers have no teardown hook; this helper
// guarantees the temporary root is removed even when the run throws or rejects.
export function withTempRoot<T>(prefix: string, run: (root: string) => T): T;
export function withTempRoot<T>(prefix: string, run: (root: string) => Promise<T>): Promise<T>;
export function withTempRoot<T>(prefix: string, run: (root: string) => T | Promise<T>): T | Promise<T> {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const cleanup = () => rmSync(root, { recursive: true, force: true });
  let result: T | Promise<T>;
  try { result = run(root); } catch (error) { cleanup(); throw error; }
  if (result instanceof Promise) return result.finally(cleanup);
  cleanup();
  return result;
}
