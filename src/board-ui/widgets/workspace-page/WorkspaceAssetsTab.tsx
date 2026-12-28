import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import { catalogListState } from "../../entities/workspace-catalog/model.js";
import type { CatalogTarget, WorkspaceCatalogBot, WorkspaceCatalogTeam } from "../../entities/workspace-catalog/types.js";
import { BTN_BASE, BTN_DEFAULT, BTN_SM, CHIP_BASE, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";

interface TaskHandlerShape {
  readonly session?: string;
  readonly capabilities?: readonly string[];
}

type BotWithOptionalFields = WorkspaceCatalogBot & {
  readonly taskHandler?: TaskHandlerShape;
  readonly cli?: string;
  readonly preset?: string;
};

type TeamWithOptionalFields = WorkspaceCatalogTeam & {
  readonly cli?: string;
  readonly preset?: string;
};

function readHandler(bot: WorkspaceCatalogBot): { session: string | null; label: string; title: string } {
  const handler = (bot as BotWithOptionalFields).taskHandler;
  const session = typeof handler?.session === "string" ? handler.session : null;
  const capabilities = Array.isArray(handler?.capabilities) ? handler.capabilities.filter(item => typeof item === "string") : [];
  const title = capabilities.length ? `taskHandler 能力：${capabilities.join(", ")}` : "taskHandler 声明";
  if (session === "resident") return { session, label: "Owner · 常驻", title };
  if (session === "per-task") return { session, label: "Owner · 按任务", title };
  return { session: null, label: "未声明 Handler", title: "尚未声明 taskHandler" };
}

function optionalLabel(record: { cli?: string; preset?: string }, fallbackCli: string, fallbackPreset: string): string {
  const cli = typeof record.cli === "string" && record.cli.trim() ? record.cli.trim() : fallbackCli;
  const preset = typeof record.preset === "string" && record.preset.trim() ? record.preset.trim() : fallbackPreset;
  return `${cli} · ${preset}`;
}

const CARD = "flex min-w-0 flex-col gap-2 rounded-[14px] border border-hairline bg-surface p-[15px] transition-[border-color,box-shadow] duration-[140ms] ease-out hover:border-line-strong hover:shadow-card";
const SECTION_TITLE = "mb-3 flex items-center justify-between text-[12px] font-semibold tracking-[0.04em] text-muted uppercase";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3.5";
const MODE_TAG = "rounded-pill border px-1.5 py-px font-mono text-[10.5px] leading-[1.5]";
const HANDLER_TAG = "rounded-pill border border-hairline bg-subtle px-1.5 py-px text-[10.5px] leading-[1.5] text-ink-secondary";

function BotAssetCard({
  bot, presetName, onLaunch,
}: {
  bot: WorkspaceCatalogBot;
  presetName: string;
  onLaunch: (target: CatalogTarget) => void;
}) {
  const record = bot as BotWithOptionalFields;
  const handler = readHandler(bot);
  const meta = optionalLabel(record, record.cli ?? "默认 CLI", record.preset ?? presetName);
  return (
    <article class={CARD} data-asset-card="true" data-asset-kind="bot" data-asset-name={bot.name}>
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <strong class="text-[14.5px] font-semibold text-ink">{bot.name}</strong>
          <span class={`${MODE_TAG} ${bot.mode === "rw" ? "border-line-strong bg-subtle text-ink" : "border-hairline bg-canvas text-ink-secondary"}`}>{bot.mode}</span>
          <span class={HANDLER_TAG} data-asset-handler={handler.session ?? "none"} title={handler.title}>{handler.label}</span>
        </div>
      </div>
      <p class="min-h-[18px] flex-1 text-[12.5px] leading-[1.5] text-ink-secondary">{bot.description.trim() || "未提供说明"}</p>
      <div class="flex items-center justify-between gap-2 border-t border-hairline pt-1.5 text-[11.5px] text-muted">
        <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono" title={meta}>{meta}</span>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
          data-asset-launch={`bot:${bot.name}`}
          onClick={() => onLaunch({ kind: "bot", bot: bot.name })}
        >
          <Icon name="terminal" size={12} /><span>启动</span>
        </button>
      </div>
    </article>
  );
}

function TeamAssetCard({
  team, presetName, onLaunch,
}: {
  team: WorkspaceCatalogTeam;
  presetName: string;
  onLaunch: (target: CatalogTarget) => void;
}) {
  const record = team as TeamWithOptionalFields;
  const meta = optionalLabel(record, `leader:${team.leader}`, record.preset ?? presetName);
  return (
    <article class={CARD} data-asset-card="true" data-asset-kind="team" data-asset-name={team.name}>
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <strong class="text-[14.5px] font-semibold text-ink">{team.name}</strong>
          <span class={`${MODE_TAG} border-hairline bg-canvas text-ink-secondary`}>team</span>
        </div>
      </div>
      <p class="min-h-[18px] flex-1 text-[12.5px] leading-[1.5] text-ink-secondary">{team.description.trim() || "未提供说明"}</p>
      <div class="flex min-w-0 flex-wrap gap-1">
        {team.roles.map(role => (
          <span key={role.name} class={`${CHIP_BASE} text-[10.5px]`}>{role.name}:{role.bot} · {role.mode}</span>
        ))}
      </div>
      <div class="flex items-center justify-between gap-2 border-t border-hairline pt-1.5 text-[11.5px] text-muted">
        <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono" title={meta}>{meta}</span>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
          data-asset-launch={`team:${team.name}`}
          onClick={() => onLaunch({ kind: "team", team: team.name })}
        >
          <Icon name="terminal" size={12} /><span>启动 Team</span>
        </button>
      </div>
    </article>
  );
}

export function WorkspaceAssetsTab({
  home,
  onLaunchTarget,
}: {
  home: string | null;
  onLaunchTarget: (home: string, target: CatalogTarget) => void;
}) {
  const { state, reload } = useWorkspaceCatalog(home);
  const view = catalogListState(state);
  const bots = state.catalog?.bots ?? [];
  const teams = state.catalog?.teams ?? [];
  const presetName = view.presets[0] ?? "默认预设";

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
        {bots.length ? (
          <div class={GRID}>
            {bots.map(bot => (
              <BotAssetCard
                key={bot.name}
                bot={bot}
                presetName={presetName}
                onLaunch={target => onLaunchTarget(home, target)}
              />
            ))}
          </div>
        ) : <div class={`${EMPTY_STATE} text-left`}>该工作区尚未声明 Bot。</div>}
      </section>
      <section aria-label="Teams 资产">
        <h2 class={SECTION_TITLE}><span>Teams · {teams.length}</span></h2>
        {teams.length ? (
          <div class={GRID}>
            {teams.map(team => (
              <TeamAssetCard
                key={team.name}
                team={team}
                presetName={presetName}
                onLaunch={target => onLaunchTarget(home, target)}
              />
            ))}
          </div>
        ) : <div class={`${EMPTY_STATE} text-left`}>该工作区尚未声明 Team。</div>}
      </section>
    </div>
  );
}
