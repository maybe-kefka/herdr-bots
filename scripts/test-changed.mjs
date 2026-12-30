import { parseArgs } from "node:util";
import { changes, runTests } from "./changed-tests.mjs";

const { values } = parseArgs({ options: { base: { type: "string" }, "dry-run": { type: "boolean" } } });
runTests(changes(values.base).files, { preview: values["dry-run"] });
