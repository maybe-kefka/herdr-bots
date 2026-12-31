// 看板服务端公共入口。
export { createBoardServer, BoardServerRuntime } from "./runtime.js";
export type {
  BoardActiveWork, BoardLifecycleSession, BoardLifecycleSnapshot, BoardServerController, BoardSessionLease, CreateBoardServerOptions,
} from "./types.js";
export { MAX_TERMINAL_SEND_TEXT } from "./types.js";
export type { BoardTerminalGroup, BoardTerminalSnapshot, BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
export type {
  BoardCatalogCommand, BoardCatalogCommandResult, BoardCatalogExecutor, WorkspaceCatalog,
} from "../runner/catalog.js";
export type {
  WorkspaceCatalogBot, WorkspaceCatalogIssue, WorkspaceCatalogTeam, WorkspaceCatalogTeamRole,
} from "@herdr-bots/protocol/catalog";
export { classifyTerminal, buildTerminalView } from "./terminal-view.js";
