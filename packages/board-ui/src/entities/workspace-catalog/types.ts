import type {
  WorkspaceCatalogBot, WorkspaceCatalogIssue, WorkspaceCatalogPayload, WorkspaceCatalogTeam, WorkspaceCatalogTeamRole,
} from "@herdr-bots/protocol/catalog";
import type { QuickLaunchTarget } from "@herdr-bots/protocol/fs-tree";

export type {
  WorkspaceCatalogBot, WorkspaceCatalogIssue, WorkspaceCatalogPayload, WorkspaceCatalogTeam, WorkspaceCatalogTeamRole,
};

export type CatalogTarget = QuickLaunchTarget;

export interface CatalogTargetEntryBase {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly mode: "ro" | "rw";
  readonly tooltip: string;
  readonly target: CatalogTarget;
}

export interface CatalogTargetEntryBot extends CatalogTargetEntryBase {
  readonly kind: "bot";
  readonly source: "shared" | "local";
  readonly spawn: "allowed" | "forbidden";
}

export interface CatalogTargetEntryTeam extends CatalogTargetEntryBase {
  readonly kind: "team";
  readonly leader: string;
  readonly roles: readonly WorkspaceCatalogTeamRole[];
}

export type CatalogTargetEntry = CatalogTargetEntryBot | CatalogTargetEntryTeam;

export type CatalogLoadStatus = "idle" | "loading" | "ready" | "error";

export interface CatalogWorktreeOption {
  readonly path: string;
  readonly label: string;
  readonly kind: "root" | "worktree";
}
