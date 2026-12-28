// 工作区能力清单 HTTP 线协议共享类型（前后端共用，纯模块，无 Node IO）。

export interface WorkspaceCatalogBot {
  readonly name: string;
  readonly description: string;
  readonly mode: "ro" | "rw";
  readonly source: "shared" | "local";
  readonly spawn: "allowed" | "forbidden";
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
