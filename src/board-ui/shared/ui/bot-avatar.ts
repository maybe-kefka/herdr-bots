import {
  COLORS, SHAPES, type ColorId, type Frame, type Shape, type ShapeId, type StateId,
} from "@meowsora/bloub-core";
import type { TaskActivity } from "../../../board/shared/tasks.js";

export type BotAvatarState =
  | "static"
  | "idle"
  | "working"
  | "thinking"
  | "attention"
  | "error"
  | "finished";

export interface BotAvatarIdentity {
  readonly shape: Shape;
  readonly shapeId: ShapeId;
  readonly colorId: ColorId;
  readonly fillHex: string;
}

const ROLE_PRESETS: Readonly<Record<string, { shape: ShapeId; color: ColorId }>> = {
  supervisor: { shape: "squircle", color: "blue" },
  router: { shape: "diamond", color: "purple" },
  console: { shape: "cloud", color: "ink" },
  coordinator: { shape: "hexagon", color: "turquoise" },
  implementer: { shape: "capsule", color: "green" },
  reviewer: { shape: "pentagon", color: "amber" },
  matt: { shape: "pebble", color: "orange" },
  researcher: { shape: "droplet", color: "purple" },
  editor: { shape: "flower", color: "pink" },
  designer: { shape: "spark", color: "pink" },
  "frontend-designer": { shape: "spark", color: "pink" },
  ops: { shape: "octopus", color: "brown" },
  triage: { shape: "ghost", color: "turquoise" },
};

const VIBRANT_COLORS: readonly ColorId[] = [
  "blue", "purple", "turquoise", "green", "orange", "amber", "pink", "brown", "ink",
];

function hashName(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function shapeById(id: ShapeId): Shape {
  return SHAPES.find(entry => entry.id === id) ?? SHAPES[0];
}

function colorHexById(id: ColorId): string {
  return COLORS.find(entry => entry.id === id)?.light ?? "#1e86fc";
}

export function resolveBotAvatarIdentity(name: string): BotAvatarIdentity {
  const key = name.trim().toLowerCase() || "bot";
  const preset = ROLE_PRESETS[key];
  if (preset) {
    return {
      shape: shapeById(preset.shape),
      shapeId: preset.shape,
      colorId: preset.color,
      fillHex: colorHexById(preset.color),
    };
  }
  const digest = hashName(key);
  const shape = SHAPES[digest % SHAPES.length] ?? SHAPES[0];
  const colorId = VIBRANT_COLORS[(digest >>> 8) % VIBRANT_COLORS.length] ?? "blue";
  return {
    shape,
    shapeId: shape.id,
    colorId,
    fillHex: colorHexById(colorId),
  };
}

export function avatarStateVisual(state: BotAvatarState, identity: BotAvatarIdentity): {
  bloubState: StateId;
  fillHex: string;
  eyeHex: string;
  animated: boolean;
  posterTime: number;
} {
  switch (state) {
    case "working":
      return { bloubState: "work", fillHex: identity.fillHex, eyeHex: "#ffffff", animated: true, posterTime: 0.4 };
    case "thinking":
      return { bloubState: "think", fillHex: identity.fillHex, eyeHex: "#ffffff", animated: true, posterTime: 0.5 };
    case "attention":
      return { bloubState: "listen", fillHex: "#f69312", eyeHex: "#ffffff", animated: true, posterTime: 0.3 };
    case "error":
      return { bloubState: "sleep", fillHex: "#fb2c3f", eyeHex: "#ffffff", animated: false, posterTime: 0.6 };
    case "idle":
      return { bloubState: "idle", fillHex: identity.fillHex, eyeHex: "#ffffff", animated: true, posterTime: 0.2 };
    case "finished":
      return { bloubState: "sleep", fillHex: "#959595", eyeHex: "#f8fafc", animated: false, posterTime: 0.5 };
    case "static":
    default:
      return { bloubState: "idle", fillHex: identity.fillHex, eyeHex: "#ffffff", animated: false, posterTime: 0.15 };
  }
}

export function terminalGroupToAvatarState(group: string | null | undefined, state?: string | null): BotAvatarState {
  if (state === "finished" || group === "finished") return "finished";
  if (group === "needs_attention") return "attention";
  if (group === "working") return "working";
  return "idle";
}

export function taskStatusToAvatarState(status: string, hasFailure = false, activity?: TaskActivity): BotAvatarState {
  if (status === "done") return "finished";
  if (hasFailure || activity === "offline" || activity === "failed") return "error";
  if (activity === "ask" || (!activity && status === "waiting")) return "attention";
  if (activity === "working" || activity === "idle") return activity;
  return "static";
}

const BODY_RADIUS = 36;

export interface SvgAvatarFrame {
  readonly bodyPath: string;
  readonly eyePaths: readonly string[];
  readonly groupTransform: string;
}

function round(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

export function frameToSvgData(frame: Frame): SvgAvatarFrame {
  const radii = frame.body.radii;
  const count = radii.length;
  const step = Math.max(1, Math.floor(count / 64));
  const parts: string[] = [];
  for (let i = 0; i < count; i += step) {
    const angle = (i / count) * Math.PI * 2;
    const r = radii[i] * BODY_RADIUS;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    parts.push(`${parts.length === 0 ? "M" : "L"}${round(x)} ${round(y)}`);
  }
  parts.push("Z");

  const eyePaths = frame.eyes.map(eye => {
    const pts = eye.points;
    if (!pts.length) return "";
    const eyeStep = Math.max(1, Math.floor(pts.length / 24));
    const segs: string[] = [];
    for (let i = 0; i < pts.length; i += eyeStep) {
      const pt = pts[i];
      segs.push(`${segs.length === 0 ? "M" : "L"}${round(pt.x * BODY_RADIUS)} ${round(pt.y * BODY_RADIUS)}`);
    }
    segs.push("Z");
    return segs.join("");
  }).filter(Boolean);

  const tx = frame.transform.x * BODY_RADIUS;
  const ty = frame.transform.y * BODY_RADIUS;
  const deg = (frame.transform.roll * 180) / Math.PI;
  const groupTransform = `translate(${round(tx)} ${round(ty)}) rotate(${round(deg)}) scale(${round(frame.transform.scaleX)} ${round(frame.transform.scaleY)})`;

  return { bodyPath: parts.join(""), eyePaths, groupTransform };
}
