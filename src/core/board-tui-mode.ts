export function shouldUsePlainTui(options: {
  stdinTTY: boolean;
  stdoutTTY: boolean;
  columns: number;
  rows: number;
  env?: NodeJS.ProcessEnv;
}): boolean {
  if (!options.stdinTTY || !options.stdoutTTY) return true;
  if (options.env?.BOTS_BOARD_LINK_PLAIN === "1") return true;
  if (!Number.isFinite(options.columns) || !Number.isFinite(options.rows)) return true;
  return options.columns < 40 || options.rows < 10;
}
