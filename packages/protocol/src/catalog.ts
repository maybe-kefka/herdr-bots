// 工作区能力清单 HTTP 线协议共享类型（前后端共用，纯模块，无 Node IO）。

import type { TaskHandlerDeclaration } from "./task-handlers.js";

export interface WorkspaceCatalogBot {
  readonly name: string;
  readonly description: string;
  readonly mode: "ro" | "rw";
  readonly source: "shared" | "local";
  readonly spawn: "allowed" | "forbidden";
  readonly taskHandler?: TaskHandlerDeclaration;
}

export interface WorkspaceCatalogTeamRole {
  readonly name: string;
  readonly bot: string;
  readonly mode: "ro" | "rw";
  readonly spawn: readonly string[];
}

export interface WorkspaceCatalogTeam {
  readonly name: string;
  readonly description: string;
  readonly leader: string;
  readonly roles: readonly WorkspaceCatalogTeamRole[];
}

export interface WorkspaceCatalogIssue {
  readonly source: "bots" | "teams" | "launches";
  readonly message: string;
}

export interface WorkspaceCatalogPayload {
  readonly home: string;
  readonly bots: readonly WorkspaceCatalogBot[];
  readonly teams: readonly WorkspaceCatalogTeam[];
  readonly launches: readonly string[];
  readonly worktrees: readonly string[];
  readonly issues?: readonly WorkspaceCatalogIssue[];
}

export interface BoardWorkspaceEntry {
  readonly path: string;
  readonly name: string;
  readonly host: boolean;
  readonly valid: boolean;
  readonly isDefault: boolean;
}

export interface BoardWorkspacesPayload {
  readonly hostHome: string;
  readonly workspaces: readonly string[];
  readonly defaultWorkspace: string;
  readonly defaultWorkspaceSource: "host" | "config" | "board";
  readonly defaultWorkspaceError: string | null;
  readonly entries: readonly BoardWorkspaceEntry[];
}

export type BoardWorkspaceDefaultSource = BoardWorkspacesPayload["defaultWorkspaceSource"];

export interface WorkspaceBrowseRoot {
  readonly label: string;
  readonly path: string;
}

export interface WorkspaceBrowseEntry {
  readonly name: string;
  readonly path: string;
  readonly hasHerdrBots: boolean;
  readonly hasGit: boolean;
  readonly registered: boolean;
  readonly hasChildren: boolean;
}

export interface WorkspaceBrowsePayload {
  readonly path: string;
  readonly name: string;
  readonly parent: string | null;
  readonly hasHerdrBots: boolean;
  readonly hasGit: boolean;
  readonly registered: boolean;
  readonly includeHidden: boolean;
  readonly truncated: boolean;
  readonly roots: readonly WorkspaceBrowseRoot[];
  readonly entries: readonly WorkspaceBrowseEntry[];
}
