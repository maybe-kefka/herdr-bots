// 看板服务端公共入口。
export { createBoardServer, BoardServerRuntime } from "./runtime.js";
export type {
  BoardActiveWork, BoardLifecycleSession, BoardLifecycleSnapshot, BoardServerController, BoardSessionLease, CreateBoardServerOptions,
} from "./types.js";
export { MAX_TERMINAL_SEND_TEXT } from "./types.js";
export type { BoardTerminalGroup, BoardTerminalSnapshot, BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
export type {
  BoardCatalogCommand, BoardCatalogCommandResult, BoardCatalogExecutor, WorkspaceCatalog, WorkspaceCatalogBot,
  WorkspaceCatalogIssue, WorkspaceCatalogTeam, WorkspaceCatalogTeamRole,
} from "../store/catalog.js";
export { classifyTerminal, buildTerminalView } from "./terminal-view.js";
