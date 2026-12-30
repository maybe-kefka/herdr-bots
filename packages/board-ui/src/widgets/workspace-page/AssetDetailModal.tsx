import { useEffect } from "preact/hooks";
import type {
  CatalogTarget, WorkspaceCatalogBot, WorkspaceCatalogTeam,
} from "../../entities/workspace-catalog/types.js";
import { baseName } from "../../shared/lib/path.js";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, CHIP_BASE } from "../../shared/ui/classes.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { Icon } from "../../shared/ui/Icon.js";

export type SelectedAsset =
  | { readonly kind: "bot"; readonly bot: WorkspaceCatalogBot }
  | { readonly kind: "team"; readonly team: WorkspaceCatalogTeam };

const BACKDROP = "fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.4)] p-4";
const CARD = "relative z-[61] flex max-h-[84vh] w-[min(560px,92vw)] flex-col overflow-hidden rounded-[16px] border border-hairline bg-surface shadow-float";
const SECTION_LABEL = "text-[11px] font-semibold tracking-[0.04em] text-muted uppercase";
const MODE_TAG = "rounded-pill border px-1.5 py-px font-mono text-[10.5px] leading-[1.5]";
const HANDLER_TAG_ACTIVE = "rounded-pill border border-accent/20 bg-accent-soft px-2 py-px text-[10.5px] leading-[1.5] text-accent";

function handlerLabel(session: "resident" | "per-task"): string {
  return session === "resident" ? "Owner · 常驻" : "Owner · 按任务";
}

export function AssetDetailModal({
  asset,
  home,
  presets,
  onClose,
  onLaunch,
}: {
  asset: SelectedAsset;
  home: string;
  presets: readonly string[];
  onClose: () => void;
  onLaunch: (target: CatalogTarget) => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const presetText = presets.length > 0 ? presets.join(", ") : "默认预设";

  if (asset.kind === "bot") {
    const { bot } = asset;
    const handler = bot.taskHandler;
    return (
      <div class={BACKDROP} data-asset-detail-modal="true" data-asset-detail-kind="bot">
        <div class="fixed inset-0" aria-hidden="true" onClick={onClose} />
        <div class={CARD} role="dialog" aria-modal="true" aria-label={`Bot 详情 ${bot.name}`}>
          <header class="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-4">
            <div class="flex min-w-0 items-center gap-3">
              <BotAvatar name={bot.name} state="idle" size={36} />
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <h2 class="m-0 text-[16px] font-semibold text-ink">{bot.name}</h2>
                  <span class={`${MODE_TAG} ${bot.mode === "rw" ? "border-line-strong bg-subtle text-ink" : "border-hairline bg-canvas text-ink-secondary"}`}>
                    {bot.mode}
                  </span>
                  {handler ? (
                    <span class={HANDLER_TAG_ACTIVE} data-asset-handler={handler.session}>
                      {handlerLabel(handler.session)}
                    </span>
                  ) : null}
                </div>
                <p class="mt-0.5 mb-0 font-mono text-[11px] text-muted">{baseName(home)}</p>
              </div>
            </div>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭详情" onClick={onClose}>
              <Icon name="close" size={15} />
            </button>
          </header>

          <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <section class="flex flex-col gap-1.5">
              <span class={SECTION_LABEL}>简介</span>
              <p class="m-0 text-[13.5px] leading-[1.6] text-ink-secondary">
                {bot.description.trim() || "未提供说明"}
              </p>
            </section>

            {handler ? (
              <section class="flex flex-col gap-2 rounded-[10px] border border-hairline bg-canvas-soft p-3">
                <div class="flex items-center justify-between gap-2">
                  <span class={SECTION_LABEL}>任务处理器声明</span>
                  <span class="text-[11.5px] text-ink-secondary">
                    {handler.session === "resident" ? "常驻会话（跨任务复用）" : "按任务独立会话"}
                  </span>
                </div>
                {handler.capabilities.length > 0 ? (
                  <div
                    class="flex flex-wrap gap-1.5"
                    data-asset-capabilities="true"
                    title={`taskHandler 能力：${handler.capabilities.join(", ")}`}
                  >
                    {handler.capabilities.map(cap => (
                      <span key={cap} class={`${CHIP_BASE} font-mono text-[11px]`}>{cap}</span>
                    ))}
                  </div>
                ) : (
                  <span class="text-[12px] text-muted">未列出特定能力标签</span>
                )}
              </section>
            ) : null}

            <section class="flex flex-col gap-2">
              <span class={SECTION_LABEL}>运行属性</span>
              <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-2 rounded-[10px] border border-hairline bg-subtle/60 px-3.5 py-2.5 text-[12px]">
                <div class="flex flex-col gap-0.5">
                  <dt class="text-[11px] text-muted">权限模式</dt>
                  <dd class="m-0 font-mono text-ink">{bot.mode === "rw" ? "rw（读写）" : "ro（只读）"}</dd>
                </div>
                <div class="flex flex-col gap-0.5">
                  <dt class="text-[11px] text-muted">派发子代理</dt>
                  <dd class="m-0 text-ink">{bot.spawn === "allowed" ? "允许" : "禁止"}</dd>
                </div>
                <div class="flex flex-col gap-0.5">
                  <dt class="text-[11px] text-muted">定义来源</dt>
                  <dd class="m-0 font-mono text-ink">{bot.source}</dd>
                </div>
                <div class="flex flex-col gap-0.5">
                  <dt class="text-[11px] text-muted">可用启动预设</dt>
                  <dd class="m-0 truncate font-mono text-ink" title={presetText}>{presetText}</dd>
                </div>
                <div class="col-span-2 flex flex-col gap-0.5">
                  <dt class="text-[11px] text-muted">所属工作区</dt>
                  <dd class="m-0 truncate font-mono text-ink-secondary" title={home}>{home}</dd>
                </div>
              </dl>
            </section>
          </div>

          <footer class="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-canvas-soft px-5 py-3">
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onClose}>关闭</button>
            <button
              type="button"
              data-asset-detail-launch="true"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
              onClick={() => {
                onClose();
                onLaunch({ kind: "bot", bot: bot.name });
              }}
            >
              <Icon name="terminal" size={12} /><span>启动会话</span>
            </button>
          </footer>
        </div>
      </div>
    );
  }

  const { team } = asset;
  return (
    <div class={BACKDROP} data-asset-detail-modal="true" data-asset-detail-kind="team">
      <div class="fixed inset-0" aria-hidden="true" onClick={onClose} />
      <div class={CARD} role="dialog" aria-modal="true" aria-label={`Team 详情 ${team.name}`}>
        <header class="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="m-0 text-[16px] font-semibold text-ink">{team.name}</h2>
              <span class={`${MODE_TAG} border-hairline bg-canvas text-ink-secondary`}>team</span>
              <span class="font-mono text-[11.5px] text-muted">leader: {team.leader}</span>
            </div>
            <p class="mt-0.5 mb-0 font-mono text-[11px] text-muted">{baseName(home)} · {team.roles.length} 个角色</p>
          </div>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭详情" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <section class="flex flex-col gap-1.5">
            <span class={SECTION_LABEL}>简介</span>
            <p class="m-0 text-[13.5px] leading-[1.6] text-ink-secondary">
              {team.description.trim() || "未提供说明"}
            </p>
          </section>

          <section class="flex flex-col gap-2" data-asset-detail-roles="true">
            <span class={SECTION_LABEL}>角色分工（{team.roles.length}）</span>
            <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
              {team.roles.map(role => {
                const isLeader = role.name === team.leader;
                return (
                  <li
                    key={role.name}
                    class="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-canvas-soft px-3 py-2 text-[12.5px]"
                  >
                    <div class="flex min-w-0 items-center gap-2">
                      <BotAvatar name={role.bot} state="static" size={20} />
                      <span class="font-semibold text-ink">{role.name}</span>
                      {isLeader ? (
                        <span class="rounded-pill border border-accent/20 bg-accent-soft px-1.5 py-px text-[10px] font-medium text-accent">
                          leader
                        </span>
                      ) : null}
                      <span class="font-mono text-[11.5px] text-muted">{role.bot}</span>
                      <span class={`${MODE_TAG} ${role.mode === "rw" ? "border-line-strong bg-surface text-ink" : "border-hairline bg-canvas text-ink-secondary"}`}>
                        {role.mode}
                      </span>
                    </div>
                    {role.spawn.length > 0 ? (
                      <span class="font-mono text-[11px] text-muted" title={`可派发角色：${role.spawn.join(", ")}`}>
                        → {role.spawn.join(", ")}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <section class="flex flex-col gap-1.5">
            <span class={SECTION_LABEL}>工作区与预设</span>
            <div class="flex flex-col gap-1 rounded-[10px] border border-hairline bg-subtle/60 px-3.5 py-2.5 text-[12px]">
              <span class="truncate font-mono text-ink-secondary" title={home}>{home}</span>
              <span class="truncate font-mono text-[11.5px] text-muted" title={presetText}>可用预设：{presetText}</span>
            </div>
          </section>
        </div>

        <footer class="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-canvas-soft px-5 py-3">
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onClose}>关闭</button>
          <button
            type="button"
            data-asset-detail-launch="true"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
            onClick={() => {
              onClose();
              onLaunch({ kind: "team", team: team.name });
            }}
          >
            <Icon name="terminal" size={12} /><span>启动 Team</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
