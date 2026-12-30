import assert from "node:assert/strict";
import { decodeResizePayload, encodeResizePayload } from "@herdr-bots/hc";
import { parseHcJson } from "@herdr-bots/hc/cli";
import { submitTerminalDelivery } from "@herdr-bots/hc/delivery";
import { TaskValidationError, validateTaskRecord } from "@herdr-bots/protocol";
import { parseFieldSpec, validateAnswers } from "@herdr-bots/protocol/fields";

for (const entry of process.argv.slice(2)) await import(entry);
for (const name of ["@herdr-bots/hc", "@herdr-bots/protocol"]) {
  for (const path of ["dist/index.js", "src/index.ts"]) {
    const specifier = `${name}/${path}`;
    await assert.rejects(import(specifier), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" }, specifier);
  }
}

assert.deepEqual(decodeResizePayload(Uint8Array.of(80, 0, 24, 0)), { cols: 80, rows: 24 });
assert.throws(() => encodeResizePayload(-1, 24), RangeError);
assert.deepEqual(parseHcJson('{"terminals":[]}'), { terminals: [] });
assert.equal(parseHcJson("invalid"), null);
assert.equal(typeof submitTerminalDelivery, "function");

assert.throws(() => validateTaskRecord({ id: "bad/id" }), TaskValidationError);
const fields = [parseFieldSpec("confirm:boolean:Confirm:required")];
assert.deepEqual(validateAnswers(fields, { confirm: false }), { confirm: false });
assert.throws(() => validateAnswers(fields, {}), /Missing required field/);
