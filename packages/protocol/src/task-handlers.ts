// 任务处理器目录的共享线协议类型（前后端与 CLI 共用，纯模块，无 Node IO）。

export const TASK_HANDLERS_PATH = "/api/task-handlers";

export type TaskHandlerSession = "resident" | "per-task";

export interface TaskHandlerDeclaration {
  readonly session: TaskHandlerSession;
  readonly capabilities: readonly string[];
}

export type TaskHandlerOrigin = "workspace" | "default";

export interface TaskHandlerEntry {
  readonly name: string;
  readonly workspace: string;
  readonly origin: TaskHandlerOrigin;
  readonly role?: string;
  readonly session: TaskHandlerSession;
  readonly capabilities: readonly string[];
  readonly mode: "ro" | "rw";
  readonly description: string;
}

export interface TaskHandlerSelection {
  readonly targetTerminalId?: string;
  readonly startNew?: boolean;
}

export interface TaskHandlerIssue {
  readonly workspace: string;
  readonly message: string;
}

export interface TaskHandlerWorkspaceGroup {
  readonly path: string;
  readonly isDefault: boolean;
  readonly ownHandlers: readonly TaskHandlerEntry[];
  readonly defaultFallbackHandlers: readonly TaskHandlerEntry[];
}

export interface TaskHandlerInstance {
  readonly terminalId: string;
  readonly name: string;
  readonly workspace: string;
  readonly cwd: string;
  readonly status: string;
}

export interface TaskHandlerCatalogPayload {
  readonly instances?: readonly TaskHandlerInstance[];
  readonly defaultWorkspace: string;
  readonly workspaces: readonly TaskHandlerWorkspaceGroup[];
  readonly issues?: readonly TaskHandlerIssue[];
}

export interface TaskHandlerCatalogInput {
  readonly defaultWorkspace: string;
  readonly workspaces: readonly string[];
}
