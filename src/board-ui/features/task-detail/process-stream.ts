// 独占执行终端的实时进度清洗与有界缓冲；常驻共享终端绝不进入此通道。
const ANSI_OSC = /\x1b\][^\x07]*(?:\x07|\x1b\\)/g;
const ANSI_CSI = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ANSI_ESCAPE = /\x1b[@-_]/g;
const CONTROL_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

export const TASK_PROCESS_MAX_CHARS = 8000;

export function cleanTerminalOutput(source: string): string {
  return String(source ?? "")
    .replace(ANSI_OSC, "")
    .replace(ANSI_CSI, "")
    .replace(ANSI_ESCAPE, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(CONTROL_CHARS, "");
}

export function decodeTerminalChunk(data: string): string {
  try {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}

export function appendProcessOutput(
  current: string,
  chunk: string,
  maxChars = TASK_PROCESS_MAX_CHARS,
): string {
  const limit = Math.max(1, Math.floor(maxChars));
  const next = `${current}${cleanTerminalOutput(chunk)}`;
  return next.length <= limit ? next : next.slice(next.length - limit);
}
