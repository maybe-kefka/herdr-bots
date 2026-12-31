import { createHash } from "node:crypto";

export function fingerprint(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
