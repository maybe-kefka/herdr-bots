export const TERMINAL_BACKGROUND = "#0c1017";
export const TERMINAL_INTERACTIVE_CURSOR = "#f8fafc";

export interface TerminalCursorAppearance {
  cursorBlink: boolean;
  cursorStyle: "bar";
  cursorInactiveStyle: "outline" | "none";
  cursorColor: string;
}

// 交互模式使用高对比闪烁竖线；只读/快照通过与背景同色的光标与关闭不活跃样式抑制残影。
export function resolveTerminalCursorAppearance(interactive: boolean): TerminalCursorAppearance {
  return {
    cursorBlink: interactive,
    cursorStyle: "bar",
    cursorInactiveStyle: interactive ? "outline" : "none",
    cursorColor: interactive ? TERMINAL_INTERACTIVE_CURSOR : TERMINAL_BACKGROUND,
  };
}
