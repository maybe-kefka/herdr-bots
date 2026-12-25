import { Icon } from "../../shared/ui/Icon.js";

export function TopStrip({
  activeWorkspaceLabel,
  listHeading,
  showKanban,
  sseConnected,
  scopeAll,
  onScopeAllChange,
  onToggleKanban,
}: {
  activeWorkspaceLabel: string;
  listHeading: string;
  showKanban: boolean;
  sseConnected: boolean;
  scopeAll: boolean;
  onScopeAllChange: (next: boolean) => void;
  onToggleKanban: () => void;
}) {
  return (
    <header class="c-top-strip">
      <div class="c-top-left">
        <span class="c-top-heading">{activeWorkspaceLabel}</span>
        <span class="c-top-ws">{showKanban ? "运行终端" : listHeading}</span>
      </div>
      <div class="c-top-right">
        <span
          class={`c-sse-inline${sseConnected ? " online" : " offline"}`}
          title={sseConnected ? "SSE 实时连接正常" : "SSE 断线重连中"}
        >
          <span class={`dot ${sseConnected ? "ok pulse" : "idle"}`} />
          <span>{sseConnected ? "实时" : "重连中"}</span>
        </span>
        <label class="c-top-scope" title="切换仅当前工作区或本机全部 hc 终端">
          <input
            type="checkbox"
            checked={scopeAll}
            onChange={event => onScopeAllChange(event.currentTarget.checked)}
          />
          <span class="c-top-scope-track" aria-hidden="true" />
          <span>全部 hc</span>
        </label>
        <button type="button" class="btn btn-sm" onClick={onToggleKanban}>
          {showKanban
            ? <><Icon name="inbox" size={13} /><span>收件箱</span></>
            : <><Icon name="kanban" size={13} /><span>终端看板</span></>}
        </button>
      </div>
    </header>
  );
}
