import { useState } from "preact/hooks";
import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import { catalogListState } from "../../entities/workspace-catalog/model.js";
import type { CatalogTarget, WorkspaceCatalogBot, WorkspaceCatalogTeam } from "../../entities/workspace-catalog/types.js";
import { BTN_BASE, BTN_DEFAULT, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { baseName } from "../../shared/lib/path.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { Icon } from "../../shared/ui/Icon.js";
import { AssetDetailModal, type SelectedAsset } from "./AssetDetailModal.js";

function readHandler(bot: WorkspaceCatalogBot): {
  session: "resident" | "per-task" | null;
  label: string | null;
  title: string;
} {
  const handler = bot.taskHandler;
  if (!handler) return { session: null, label: null, title: "" };
  const capabilities = handler.capabilities ?? [];
  const title = capabilities.length ? `taskHandler 能力：${capabilities.join(", ")}` : "taskHandler 声明";
  return {
    session: handler.session,
    label: handler.session === "resident" ? "Owner · 常驻" : "Owner · 按任务",
    title,
  };
}

const CARD = "group flex min-h-[144px] min-w-0 cursor-pointer flex-col gap-2 rounded-[14px] border border-hairline bg-surface p-[15px] transition-[border-color,box-shadow] duration-[140ms] ease-out hover:border-line-strong hover:shadow-card";
const BORROW_CARD = "flex min-h-[144px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-line-strong bg-transparent p-[15px] text-center text-ink-secondary transition-[border-color,background-color,color] duration-[140ms] ease-out hover:border-ink-secondary hover:bg-surface hover:text-ink";
const SECTION_TITLE = "mb-3 flex items-center justify-between text-[12px] font-semibold tracking-[0.04em] text-muted uppercase";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3.5";
const MODE_TAG = "rounded-pill border px-1.5 py-px font-mono text-[10.5px] leading-[1.5]";
const HANDLER_TAG_ACTIVE = "rounded-pill border border-accent/20 bg-accent-soft px-1.5 py-px text-[10.5px] leading-[1.5] text-accent";

function BotAssetCard({
  bot, onInspect, onLaunch,
}: {
  bot: WorkspaceCatalogBot;
  onInspect: () => void;
  onLaunch: (target: CatalogTarget) => void;
}) {
  const handler = readHandler(bot);
  return (
    <div
      class={CARD}
      role="button"
      tabIndex={0}
      data-asset-card="true"
      data-asset-kind="bot"
      data-asset-name={bot.name}
      onClick={onInspect}
      onKeyDown={event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onInspect();
      }}
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <BotAvatar name={bot.name} state="static" size={24} />
          <strong class="text-[14.5px] font-semibold text-ink">{bot.name}</strong>
          <span class={`${MODE_TAG} ${bot.mode === "rw" ? "border-line-strong bg-subtle text-ink" : "border-hairline bg-canvas text-ink-secondary"}`}>{bot.mode}</span>
          {handler.session && handler.label ? (
            <span class={HANDLER_TAG_ACTIVE} data-asset-handler={handler.session} title={handler.title}>{handler.label}</span>
          ) : null}
        </div>
      </div>
      <p class="m-0 line-clamp-2 min-h-[18px] flex-1 text-[12.5px] leading-[1.5] text-ink-secondary">
        {bot.description.trim() || "未提供说明"}
      </p>
      <div class="flex items-center justify-between gap-2 border-t border-hairline pt-2 text-[11.5px] text-muted">
        <span class="transition-colors duration-[120ms] group-hover:text-ink-secondary">查看详情</span>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
          data-asset-launch={`bot:${bot.name}`}
          onClick={event => {
            event.stopPropagation();
            onLaunch({ kind: "bot", bot: bot.name });
          }}
        >
          <Icon name="terminal" size={12} /><span>启动</span>
        </button>
      </div>
    </div>
  );
}

function TeamAssetCard({
  team, onInspect, onLaunch,
}: {
  team: WorkspaceCatalogTeam;
  onInspect: () => void;
  onLaunch: (target: CatalogTarget) => void;
}) {
  return (
    <div
      class={CARD}
      role="button"
      tabIndex={0}
      data-asset-card="true"
      data-asset-kind="team"
      data-asset-name={team.name}
      onClick={onInspect}
      onKeyDown={event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onInspect();
      }}
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <strong class="text-[14.5px] font-semibold text-ink">{team.name}</strong>
          <span class={`${MODE_TAG} border-hairline bg-canvas text-ink-secondary`}>team</span>
        </div>
        <span class="shrink-0 font-mono text-[11px] text-muted">{team.roles.length} 角色</span>
      </div>
      <p class="m-0 line-clamp-2 min-h-[18px] flex-1 text-[12.5px] leading-[1.5] text-ink-secondary">
        {team.description.trim() || "未提供说明"}
      </p>
      <div class="flex items-center justify-between gap-2 border-t border-hairline pt-2 text-[11.5px] text-muted">
        <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono">leader: {team.leader}</span>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
          data-asset-launch={`team:${team.name}`}
          onClick={event => {
            event.stopPropagation();
            onLaunch({ kind: "team", team: team.name });
          }}
        >
          <Icon name="terminal" size={12} /><span>启动 Team</span>
        </button>
      </div>
    </div>
  );
}

function BorrowDefaultCard({
  kind,
  defaultWorkspace,
  onClick,
}: {
  kind: "bot" | "team";
  defaultWorkspace: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={BORROW_CARD}
      data-borrow-default-launch={kind}
      title={`从默认工作区 ${defaultWorkspace} 启动 ${kind === "bot" ? "Bot" : "Team"} 到当前工作区`}
      onClick={onClick}
    >
      <span class="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-subtle text-[18px] leading-none font-normal text-muted">
        ＋
      </span>
      <span class="text-[13px] font-medium">从默认工作区启动</span>
      <span class="font-mono text-[11px] text-muted">{baseName(defaultWorkspace)}</span>
    </button>
  );
}

export function WorkspaceAssetsTab({
  home,
  defaultWorkspace = null,
  onLaunchTarget,
  onBorrowDefault,
}: {
  home: string | null;
  defaultWorkspace?: string | null;
  onLaunchTarget: (home: string, target: CatalogTarget) => void;
  onBorrowDefault?: (kind: "bot" | "team") => void;
}) {
  const { state, reload } = useWorkspaceCatalog(home);
  const view = catalogListState(state);
  const bots = state.catalog?.bots ?? [];
  const teams = state.catalog?.teams ?? [];
  const showBorrowCard = Boolean(home && defaultWorkspace && defaultWorkspace !== home && onBorrowDefault);
  const [selectedAsset, setSelectedAsset] = useState<SelectedAsset | null>(null);

  if (!home) return <div class={EMPTY_STATE}>未选择工作区。</div>;
  if (view.phase === "error") {
    return (
      <div class="flex flex-col gap-3" role="alert" data-workspace-assets-error="true">
        <p class="text-[13px] text-danger">{view.message}</p>
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} self-start`} onClick={reload}>重试</button>
      </div>
    );
  }
  if (view.phase === "loading" || view.phase === "idle") {
    return <div class="py-8 text-[13px] text-muted" role="status" data-workspace-assets-loading="true">正在读取工作区资产…</div>;
  }

  return (
    <div class="flex flex-col gap-7" data-workspace-assets="true">
      {view.issues.length > 0 ? (
        <div class="rounded-sm border border-attention-border bg-attention-soft px-3 py-2 text-[12px] text-attention" role="status" data-asset-issues="true">
          {view.issues.map(issue => <p key={issue.source}>{issue.message}</p>)}
        </div>
      ) : null}
      <section aria-label="Bots 资产">
        <h2 class={SECTION_TITLE}><span>Bots · {bots.length}</span></h2>
        {bots.length || showBorrowCard ? (
          <div class={GRID}>
            {bots.map(bot => (
              <BotAssetCard
                key={bot.name}
                bot={bot}
                onInspect={() => setSelectedAsset({ kind: "bot", bot })}
                onLaunch={target => onLaunchTarget(home, target)}
              />
            ))}
            {showBorrowCard ? (
              <BorrowDefaultCard
                kind="bot"
                defaultWorkspace={defaultWorkspace!}
                onClick={() => onBorrowDefault!("bot")}
              />
            ) : null}
          </div>
        ) : <div class={`${EMPTY_STATE} text-left`}>该工作区尚未声明 Bot。</div>}
      </section>
      <section aria-label="Teams 资产">
        <h2 class={SECTION_TITLE}><span>Teams · {teams.length}</span></h2>
        {teams.length || showBorrowCard ? (
          <div class={GRID}>
            {teams.map(team => (
              <TeamAssetCard
                key={team.name}
                team={team}
                onInspect={() => setSelectedAsset({ kind: "team", team })}
                onLaunch={target => onLaunchTarget(home, target)}
              />
            ))}
            {showBorrowCard ? (
              <BorrowDefaultCard
                kind="team"
                defaultWorkspace={defaultWorkspace!}
                onClick={() => onBorrowDefault!("team")}
              />
            ) : null}
          </div>
        ) : <div class={`${EMPTY_STATE} text-left`}>该工作区尚未声明 Team。</div>}
      </section>
      {selectedAsset ? (
        <AssetDetailModal
          asset={selectedAsset}
          home={home}
          presets={view.presets}
          onClose={() => setSelectedAsset(null)}
          onLaunch={target => onLaunchTarget(home, target)}
        />
      ) : null}
    </div>
  );
}
