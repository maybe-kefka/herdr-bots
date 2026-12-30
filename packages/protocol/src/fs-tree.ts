// 看板文件树与只读文件预览共享契约（前后端共用，纯模块，无 Node IO）。

export interface FsEntryBase {
  readonly name: string;
  readonly path: string;       // 相对 workspace 根的 POSIX 路径
  readonly mtimeMs: number;
  readonly hidden: boolean;
  readonly heavy: boolean;
}

export interface FsDirEntry extends FsEntryBase {
  readonly kind: "dir";
  readonly symlink: boolean;
}

export interface FsFileEntry extends FsEntryBase {
  readonly kind: "file";
  readonly size: number;
  readonly symlink: boolean;
}

export type FsTreeEntry = FsDirEntry | FsFileEntry;

export type QuickLaunchTarget =
  | { readonly kind: "bot"; readonly bot: string }
  | { readonly kind: "team"; readonly team: string };

export type BoardFsEvent =
  | {
    readonly kind: "dirs";
    readonly seq: number;
    readonly home: string;
    readonly dirs: readonly string[];
    readonly catalogChanged: boolean;
    readonly changedAt: string;
  }
  | {
    readonly kind: "overflow";
    readonly seq: number;
    readonly home: string;
    readonly catalogChanged: boolean;
    readonly changedAt: string;
  };

export type FsWatchState = "watched" | "unwatched-heavy" | "cap-reached" | "unsupported";

export interface FsWatchPathState {
  readonly path: string;
  readonly watchState: FsWatchState;
  readonly reason?: string;
}

export interface FsWatchResponse {
  readonly clientId: string;
  readonly home: string;
  readonly paths: readonly FsWatchPathState[];
  readonly fsSeq: number;
}

export interface FsTreeResponse {
  readonly home: string;
  readonly path: string;
  readonly entries: readonly FsTreeEntry[];
  readonly total: number;
  readonly truncated: boolean;
}

export interface FsFilePreviewResponse {
  readonly home: string;
  readonly path: string;
  readonly kind: "text" | "image";
  readonly mime: string;
  readonly size: number;
  readonly mtimeMs?: number;
  readonly content?: string;
  readonly rawUrl?: string;
}

const NAME_COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function naturalCompare(a: string, b: string): number {
  const primary = NAME_COLLATOR.compare(a, b);
  if (primary !== 0) return primary;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareFsEntries(a: FsTreeEntry, b: FsTreeEntry): number {
  if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
  return naturalCompare(a.name, b.name);
}
