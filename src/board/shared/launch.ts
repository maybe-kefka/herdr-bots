// 快捷启动预览与回执 HTTP 线协议共享类型（前后端共用，纯模块，无 Node IO）。

export interface QuickLaunchPreviewResult {
  readonly ok: true;
  readonly kind: "bot" | "team";
  readonly bot: string | null;
  readonly team: string | null;
  readonly role: string | null;
  readonly cli: string;
  readonly provider: string | null;
  readonly model: string | null;
  readonly thinking: string | null;
  readonly mode: "ro" | "rw";
  readonly trust: string;
  readonly cwd: string;
  readonly launchPreset: string | null;
  readonly matchedBy: string | null;
  readonly name: string | null;
  readonly scope: string | null;
  readonly taskId?: string | null;
}

export interface QuickLaunchReceipt {
  readonly ok: true;
  readonly terminal: string;
  readonly name: string;
  readonly mode: "ro" | "rw";
  readonly cwd: string;
  readonly launch: {
    readonly cli: string;
    readonly provider: string | null;
    readonly model: string | null;
    readonly thinking: string | null;
  };
  readonly team?: string;
  readonly runId?: string;
  readonly watcher?: string;
}
