import { createEngine, type AvatarEngine } from "@meowsora/bloub-core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  avatarStateVisual, frameToSvgData, resolveBotAvatarIdentity,
  type BotAvatarState, type SvgAvatarFrame,
} from "./bot-avatar.js";

const FRAME_INTERVAL_MS = 34;

export function BotAvatar({
  name,
  state = "static",
  size = 24,
  animate,
  label,
  class: className = "",
}: {
  name: string;
  state?: BotAvatarState;
  size?: number;
  animate?: boolean;
  label?: string;
  class?: string;
}) {
  const identity = useMemo(() => resolveBotAvatarIdentity(name), [name]);
  const visual = useMemo(() => avatarStateVisual(state, identity), [state, identity]);
  const shouldAnimate = animate ?? visual.animated;
  const engineRef = useRef<AvatarEngine | null>(null);
  const clockOffsetRef = useRef(0);

  const initialFrame = useMemo<SvgAvatarFrame>(() => {
    const engine = createEngine({
      shape: identity.shape,
      state: visual.bloubState,
      now: 0,
    });
    engineRef.current = engine;
    clockOffsetRef.current = 0;
    return frameToSvgData(engine.sample(visual.posterTime, size));
  }, [identity.shapeId, visual.bloubState, visual.posterTime, size]);

  const [frame, setFrame] = useState<SvgAvatarFrame>(initialFrame);

  useEffect(() => {
    setFrame(initialFrame);
  }, [initialFrame]);

  useEffect(() => {
    if (!shouldAnimate || typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
      return;
    }
    const engine = engineRef.current;
    if (!engine) return;
    if (state === "attention") engine.play("hop", 0);
    let rafId = 0;
    let startMs = performance.now();
    let lastDrawMs = 0;
    let stopped = false;

    const tick = (nowMs: number) => {
      if (stopped) return;
      if (typeof document === "undefined" || !document.hidden) {
        if (nowMs - lastDrawMs >= FRAME_INTERVAL_MS) {
          lastDrawMs = nowMs;
          const elapsed = (nowMs - startMs) / 1000 + clockOffsetRef.current;
          setFrame(frameToSvgData(engine.sample(elapsed, size)));
        }
      } else {
        startMs = nowMs;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [shouldAnimate, state, size, initialFrame]);

  const ariaLabel = label ?? `${name} (${state})`;
  return (
    <span
      class={`inline-flex shrink-0 items-center justify-center ${className}`}
      data-bot-avatar={name}
      data-bot-avatar-shape={identity.shapeId}
      data-bot-avatar-state={state}
      title={ariaLabel}
      aria-label={ariaLabel}
    >
      <svg
        width={size}
        height={size}
        viewBox="-50 -50 100 100"
        fill="none"
        aria-hidden="true"
        class="block overflow-visible"
      >
        <g transform={frame.groupTransform}>
          <path d={frame.bodyPath} fill={visual.fillHex} />
          {frame.eyePaths.map((d, index) => (
            <path key={index} d={d} fill={visual.eyeHex} />
          ))}
        </g>
      </svg>
    </span>
  );
}
