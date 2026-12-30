import { runtimeCliBinDir as core } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export { findLinkedWorktreeRoot, runtimeCliShimKey, type RuntimeCliBinOptions } from "@herdr-bots/bots/runner";
export const runtimeCliBinDir = bindRuntime(core);
