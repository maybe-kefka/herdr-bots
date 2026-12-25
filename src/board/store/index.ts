// 看板存储、发现、字段与投递公共入口。
export { DEFAULT_BOARD_HOST, DEFAULT_BOARD_PORT, resolveBoardSettings } from "../../config/board-config.js";
export type { BoardLinkPlanState, BoardMountMode, BoardPlanReason, BoardPlanState } from "../../types.js";
export { cliEntryPath } from "../../workspace/paths.js";
export * from "./types.js";
export * from "./paths.js";
export * from "./fields.js";
export * from "./items.js";
export * from "./discovery.js";
export * from "./delivery.js";
export * from "./assets.js";
export { hcAvailable, hcBoardTerminals, hcGetTerminal, hcRun, type HcExecOptions } from "../hc/cli.js";
