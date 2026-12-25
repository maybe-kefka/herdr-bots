import { spawn, spawnSync, type ChildProcess } from "node:child_process";

export const PTY_BRIDGE_PROBE_CODE = "import pty, termios, fcntl, select, struct, base64, json";

export const PTY_BRIDGE_SCRIPT = String.raw`import base64, errno, fcntl, json, os, pty, select, signal, struct, subprocess, sys, termios, time

terminal_id = sys.argv[1]
history = sys.argv[2]
cols = int(sys.argv[3])
rows = int(sys.argv[4])

master_fd, slave_fd = pty.openpty()

def set_winsize(c, r):
    fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", int(r), int(c), 0, 0))

set_winsize(cols, rows)

def child_setup():
    os.setsid()
    fcntl.ioctl(0, termios.TIOCSCTTY, 0)

try:
    proc = subprocess.Popen(
        ["hc", "attach", "--history", history, terminal_id],
        stdin=slave_fd, stdout=slave_fd, stderr=slave_fd,
        close_fds=True, preexec_fn=child_setup,
    )
except Exception:
    os.close(slave_fd)
    os.close(master_fd)
    sys.exit(1)
os.close(slave_fd)

stopping = False

def on_signal(signum, frame):
    global stopping
    stopping = True

signal.signal(signal.SIGTERM, on_signal)
signal.signal(signal.SIGHUP, on_signal)

def write_all(fd, data):
    view = memoryview(data)
    while len(view):
        written = os.write(fd, view)
        view = view[written:]

def kill_child(force=False):
    sig = signal.SIGKILL if force else signal.SIGTERM
    try:
        os.killpg(proc.pid, sig)
    except OSError:
        try:
            proc.kill()
        except OSError:
            pass

def handle_command(raw_line):
    line = raw_line.strip()
    if not line:
        return
    try:
        message = json.loads(line.decode("utf-8"))
    except Exception:
        return
    if not isinstance(message, dict):
        return
    kind = message.get("type")
    if kind == "input":
        try:
            data = base64.b64decode(str(message.get("data", "")), validate=True)
        except Exception:
            return
        if data:
            try:
                write_all(master_fd, data)
            except OSError:
                pass
    elif kind == "resize":
        try:
            set_winsize(int(message.get("cols")), int(message.get("rows")))
            os.killpg(proc.pid, signal.SIGWINCH)
        except (OSError, ValueError, TypeError):
            pass
    elif kind == "detach":
        try:
            write_all(master_fd, b"\x1c")
        except OSError:
            pass

stdin_buffer = b""
exit_code = 0
while True:
    if stopping:
        exit_code = 1
        break
    if proc.poll() is not None:
        break
    try:
        ready, _, _ = select.select([master_fd, 0], [], [], 0.05)
    except (OSError, ValueError):
        break
    if master_fd in ready:
        try:
            data = os.read(master_fd, 65536)
        except OSError:
            data = b""
        if not data:
            if proc.poll() is not None:
                break
            continue
        try:
            write_all(1, data)
        except OSError:
            exit_code = 1
            break
    if 0 in ready:
        try:
            chunk = os.read(0, 65536)
        except OSError:
            chunk = b""
        if not chunk:
            try:
                write_all(master_fd, b"\x1c")
            except OSError:
                pass
            break
        stdin_buffer += chunk
        while b"\n" in stdin_buffer:
            line, stdin_buffer = stdin_buffer.split(b"\n", 1)
            handle_command(line)

while True:
    try:
        ready, _, _ = select.select([master_fd], [], [], 0.02)
    except (OSError, ValueError):
        break
    if not ready:
        break
    try:
        data = os.read(master_fd, 65536)
    except OSError:
        break
    if not data:
        break
    try:
        write_all(1, data)
    except OSError:
        break

if stopping or exit_code != 0:
    kill_child(False)
    deadline = time.time() + 0.05
    while proc.poll() is None and time.time() < deadline:
        time.sleep(0.005)
    if proc.poll() is None:
        kill_child(True)
        deadline = time.time() + 0.05
        while proc.poll() is None and time.time() < deadline:
            time.sleep(0.005)
else:
    try:
        proc.wait(timeout=1.5)
    except Exception:
        kill_child(False)
        deadline = time.time() + 0.2
        while proc.poll() is None and time.time() < deadline:
            time.sleep(0.01)
        if proc.poll() is None:
            kill_child(True)

try:
    code = proc.wait(timeout=0.5)
except Exception:
    code = 1
try:
    os.close(master_fd)
except OSError:
    pass
sys.exit(0 if code == 0 and not stopping else 1)`;

export interface PtyBridgeDetectionOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  python?: string;
  probe?: (python: string, env: NodeJS.ProcessEnv) => boolean;
}

export interface PtyBridgeAvailability {
  available: boolean;
  python: string | null;
  reason: string | null;
}

function defaultProbe(python: string, env: NodeJS.ProcessEnv): boolean {
  try {
    const result = spawnSync(python, ["-c", PTY_BRIDGE_PROBE_CODE], {
      env,
      stdio: "ignore",
      timeout: 2500,
    });
    return !result.error && result.status === 0;
  } catch {
    return false;
  }
}

function resolvePython(options: PtyBridgeDetectionOptions): string {
  const configured = options.python;
  return typeof configured === "string" && configured.trim() ? configured.trim() : "python3";
}

export function detectPtyBridge(options: PtyBridgeDetectionOptions = {}): PtyBridgeAvailability {
  const platform = options.platform ?? process.platform;
  if (platform === "win32") {
    return { available: false, python: null, reason: "Interactive PTY bridging is unavailable on Windows" };
  }
  const env = options.env ?? process.env;
  const python = resolvePython(options);
  const probe = options.probe ?? defaultProbe;
  let ok = false;
  try {
    ok = probe(python, env);
  } catch {
    ok = false;
  }
  if (!ok) {
    return {
      available: false,
      python: null,
      reason: `Interactive PTY bridging requires ${python} with the Python standard library`,
    };
  }
  return { available: true, python, reason: null };
}

export interface SpawnPtyBridgeOptions {
  terminalId: string;
  history: number;
  cols: number;
  rows: number;
  env?: NodeJS.ProcessEnv;
  python?: string;
}

export interface PtyBridge {
  readonly child: ChildProcess;
  readonly pid: number | undefined;
  writeControl(message: Record<string, unknown>): boolean;
  sendInput(dataBase64: string): boolean;
  resize(cols: number, rows: number): boolean;
  detach(): boolean;
  terminate(): void;
}

export function spawnPtyBridge(options: SpawnPtyBridgeOptions): PtyBridge {
  const env = options.env ?? process.env;
  const python = options.python ?? resolvePython(options);
  const child = spawn(
    python,
    ["-u", "-c", PTY_BRIDGE_SCRIPT, options.terminalId, String(options.history), String(options.cols), String(options.rows)],
    { env, stdio: ["pipe", "pipe", "pipe"] },
  );
  const writeControl = (message: Record<string, unknown>): boolean => {
    if (!child.stdin || child.stdin.destroyed || child.stdin.writableEnded) return false;
    try {
      child.stdin.write(`${JSON.stringify(message)}\n`);
      return true;
    } catch {
      return false;
    }
  };
  return {
    child,
    get pid() { return child.pid; },
    writeControl,
    sendInput(dataBase64: string) { return writeControl({ type: "input", data: dataBase64 }); },
    resize(cols: number, rows: number) { return writeControl({ type: "resize", cols, rows }); },
    detach() { return writeControl({ type: "detach" }); },
    terminate() {
      try {
        child.kill("SIGTERM");
      } catch {
        /* already exited */
      }
    },
  };
}
