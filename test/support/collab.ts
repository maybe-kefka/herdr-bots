import assert from "node:assert/strict";
import { waitForTerminalDelivery } from "../../dist/board/hc/terminal-delivery.js";

export type CliResult = { status: number | null; stdout: string; stderr: string };

export function queuedCollabId(receipt: Record<string, unknown>) {
  assert.equal(receipt.ok, true);
  assert.equal(receipt.status, "queued");
  assert.ok(typeof receipt.id === "string" && receipt.id.length > 0);
  assert.equal(receipt.progressSeq, null);
  assert.equal(receipt.targetInboxSeq, null);
  return receipt.id;
}

// The foreground JSON is immutable. Only the holder's confirmation has final sequences after queuing.
export function confirmedCollab(home: string, result: CliResult) {
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const receipt = JSON.parse(result.stdout) as Record<string, unknown>;
  assert.equal(receipt.ok, true);
  const keys = ["files", "from", "kind", "ok", "progressSeq", "scope", "targetInboxSeq", "to"];
  if (receipt.kind === "message" || receipt.kind === "handoff") keys.push("handoff", "message");
  if (receipt.status === "queued") keys.push("id", "status");
  assert.deepEqual(Object.keys(receipt).sort(), keys.sort());

  let confirmation: Record<string, unknown> = receipt;
  let warnings = result.stderr;
  if (receipt.status === "queued") {
    const id = queuedCollabId(receipt);
    const final = waitForTerminalDelivery(home, id, 15000);
    assert.equal(final.status, "delivered", JSON.stringify(final));
    assert.equal(final.id, id);
    assert.equal(final.target, receipt.to);
    assert.ok(final.confirmation && typeof final.confirmation === "object");
    confirmation = final.confirmation as Record<string, unknown>;
    assert.ok(Array.isArray(confirmation.warnings));
    warnings = confirmation.warnings.join("\n");
  }
  const { progressSeq, targetInboxSeq } = confirmation;
  assert.ok(Number.isInteger(progressSeq) || (progressSeq === null && (receipt.kind === "message" || receipt.kind === "handoff")));
  assert.ok(Number.isInteger(targetInboxSeq));
  return { receipt, progressSeq, targetInboxSeq, warnings };
}
