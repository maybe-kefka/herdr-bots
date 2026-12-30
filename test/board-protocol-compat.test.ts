import assert from "node:assert/strict";
import test from "node:test";
import * as protocol from "@herdr-bots/protocol";
import { TaskValidationError, validateTaskRecord } from "@herdr-bots/board/store";
import { answersFromPairs, parseFieldSpec } from "@herdr-bots/protocol/fields";

test("Board and protocol callers can catch each other's task validation errors", () => {
  const invalid = { id: "bad/id" };
  assert.throws(() => protocol.validateTaskRecord(invalid), TaskValidationError);
  assert.throws(() => validateTaskRecord(invalid), protocol.TaskValidationError);
});

test("protocol accepts Ask fields and answers parsed by the field helpers", () => {
  const fields = [parseFieldSpec("checks:multiselect:Checks:lint,tests:required")];
  const answers = answersFromPairs(fields, ["checks=tests,lint,tests"]);
  assert.deepEqual(protocol.validateAnswers(fields, answers), { checks: ["tests", "lint"] });
  assert.throws(() => protocol.validateAnswers(fields, { checks: ["unknown"] }), /expects a list from/);
});
