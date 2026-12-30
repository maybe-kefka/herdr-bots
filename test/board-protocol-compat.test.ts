import assert from "node:assert/strict";
import test from "node:test";
import * as protocol from "@herdr-bots/protocol";
import { TaskValidationError } from "../dist/board/shared/tasks.js";
import { parseFieldSpec } from "../dist/board/store/fields.js";
import { answersFromPairs, validateTaskRecord } from "../dist/board/store/protocol.js";

test("Board and protocol callers can catch each other's task validation errors", () => {
  const invalid = { id: "bad/id" };
  assert.throws(() => protocol.validateTaskRecord(invalid), TaskValidationError);
  assert.throws(() => validateTaskRecord(invalid), protocol.TaskValidationError);
});

test("protocol accepts Ask fields and answers parsed by Board callers", () => {
  const fields = [parseFieldSpec("checks:multiselect:Checks:lint,tests:required")];
  const answers = answersFromPairs(fields, ["checks=tests,lint,tests"]);
  assert.deepEqual(protocol.validateAnswers(fields, answers), { checks: ["tests", "lint"] });
  assert.throws(() => protocol.validateAnswers(fields, { checks: ["unknown"] }), /expects a list from/);
});
