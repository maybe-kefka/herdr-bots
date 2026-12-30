import assert from "node:assert/strict";
import test from "node:test";
import {
  cursorScrollTop, findLastContentRow, FOLLOW_BOTTOM_THRESHOLD, normalizeWheelDelta,
  resolveScrollTargetRow, resolveWheelRoute, type WheelRouteInput,
} from "@herdr-bots/board-ui/shared/lib/terminal-scroll";

function input(overrides: Partial<WheelRouteInput> = {}): WheelRouteInput {
  return {
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    shiftKey: false,
    pageHeight: 600,
    lineHeight: 20,
    rowHeight: 20,
    wrapScrollTop: 0,
    wrapScrollLeft: 0,
    wrapScrollHeight: 1600,
    wrapClientHeight: 600,
    wrapScrollWidth: 2400,
    wrapClientWidth: 900,
    xtermViewportY: 0,
    xtermBaseY: 0,
    ...overrides,
  };
}

test("normalizeWheelDelta converts pixel, line and page deltas", () => {
  assert.deepEqual(normalizeWheelDelta({ deltaX: 12, deltaY: -36, deltaMode: 0 }), { x: 12, y: -36 });
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: -3, deltaMode: 1, lineHeight: 18 }), { x: 0, y: -54 });
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: 2, deltaMode: 2, pageHeight: 500 }), { x: 0, y: 1000 });
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: 1, deltaMode: 9 }), { x: 0, y: 1 });
  // Missing dimensions fall back to safe line/page units.
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: 2, deltaMode: 1 }), { x: 0, y: 32 });
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: 1, deltaMode: 2 }), { x: 0, y: 600 });
});

test("horizontal wheel and Shift+wheel scroll the wrapper horizontally only when it overflows", () => {
  const right = resolveWheelRoute(input({ deltaX: 120 }));
  assert.equal(right.handled, true);
  assert.equal(right.wrapScrollLeft, 120);
  assert.equal(right.wrapScrollTop, 0);
  assert.equal(right.xtermScrollLines, 0);
  assert.equal(right.stickToBottom, null);

  const shift = resolveWheelRoute(input({ deltaY: 90, shiftKey: true }));
  assert.equal(shift.handled, true);
  assert.equal(shift.wrapScrollLeft, 90);
  assert.equal(shift.xtermScrollLines, 0);
  assert.equal(shift.stickToBottom, null);

  const clamped = resolveWheelRoute(input({ deltaX: 99999, wrapScrollLeft: 0 }));
  assert.equal(clamped.wrapScrollLeft, 1500);

  const noOverflow = resolveWheelRoute(input({ deltaX: 40, wrapScrollWidth: 900, wrapClientWidth: 900 }));
  assert.equal(noOverflow.handled, false);
  assert.equal(noOverflow.wrapScrollLeft, 0);
});

test("interactive alternate buffers and unmodified tracked wheels go directly to xterm", () => {
  const wheel = { deltaY: -80, wrapScrollTop: 40, xtermViewportY: 12, xtermBaseY: 12 };
  const tracked = { buffer: "normal", mouseTracking: true } as const;
  const alternate = { buffer: "alternate", mouseTracking: false } as const;
  for (const mode of [{ interactive: tracked }, { interactive: alternate }, { interactive: alternate, shiftKey: true }]) {
    assert.deepEqual(resolveWheelRoute(input({ ...wheel, ...mode })), {
      handled: false, wrapScrollTop: 40, wrapScrollLeft: 0, xtermScrollLines: 0, stickToBottom: null,
    });
  }
  const shifted = resolveWheelRoute(input({ ...wheel, deltaY: 80, interactive: tracked, shiftKey: true }));
  assert.equal(shifted.wrapScrollLeft, 80);
  for (const interactive of [undefined, { buffer: "normal", mouseTracking: false } as const]) {
    const route = resolveWheelRoute(input({ ...wheel, interactive }));
    assert.equal(route.handled, true);
    assert.equal(route.xtermScrollLines, -2);
    assert.equal(route.stickToBottom, false);
  }
});

test("scrolling up first drains wrapper scrollTop, then scrolls xterm scrollback, and pauses follow", () => {
  const wrapOnly = resolveWheelRoute(input({ deltaY: -60, wrapScrollTop: 60, xtermViewportY: 10, xtermBaseY: 20 }));
  assert.equal(wrapOnly.handled, true);
  assert.equal(wrapOnly.wrapScrollTop, 0);
  assert.equal(wrapOnly.xtermScrollLines, 0);
  assert.equal(wrapOnly.stickToBottom, false);

  const remaining = resolveWheelRoute(input({ deltaY: -100, wrapScrollTop: 40, xtermViewportY: 10, xtermBaseY: 20 }));
  assert.equal(remaining.wrapScrollTop, 0);
  // 60px left at 20px/row => 3 lines.
  assert.equal(remaining.xtermScrollLines, -3);
  assert.equal(remaining.stickToBottom, false);

  const topClamped = resolveWheelRoute(input({ deltaY: -200, wrapScrollTop: 0, xtermViewportY: 2, xtermBaseY: 20 }));
  assert.equal(topClamped.xtermScrollLines, -2, "never scroll above available scrollback");
  assert.equal(topClamped.stickToBottom, false);

  const atTop = resolveWheelRoute(input({ deltaY: -50, wrapScrollTop: 0, xtermViewportY: 0, xtermBaseY: 20 }));
  assert.equal(atTop.handled, true);
  assert.equal(atTop.xtermScrollLines, 0);
  assert.equal(atTop.stickToBottom, false);
});

test("scrolling down first drains xterm scrollback to baseY, then scrolls wrapper downward", () => {
  const inScrollback = resolveWheelRoute(input({ deltaY: 40, wrapScrollTop: 500, xtermViewportY: 7, xtermBaseY: 10 }));
  assert.equal(inScrollback.handled, true);
  assert.equal(inScrollback.xtermScrollLines, 2);
  assert.equal(inScrollback.wrapScrollTop, 500, "wrapper waits until xterm reaches baseY");
  assert.equal(inScrollback.stickToBottom, false);

  const spill = resolveWheelRoute(input({ deltaY: 60, wrapScrollTop: 900, xtermViewportY: 9, xtermBaseY: 10 }));
  assert.equal(spill.xtermScrollLines, 1);
  assert.equal(spill.wrapScrollTop, 940, "remaining 40px scrolls the wrapper");
  assert.equal(spill.stickToBottom, false);

  const wrapOnly = resolveWheelRoute(input({ deltaY: 100, wrapScrollTop: 900, xtermViewportY: 10, xtermBaseY: 10 }));
  assert.equal(wrapOnly.xtermScrollLines, 0);
  assert.equal(wrapOnly.wrapScrollTop, 1000);
  assert.equal(wrapOnly.stickToBottom, true, "at wrapper bottom and xterm baseY follow resumes");

  const clamped = resolveWheelRoute(input({ deltaY: 9999, wrapScrollTop: 900, xtermViewportY: 10, xtermBaseY: 10 }));
  assert.equal(clamped.wrapScrollTop, 1000);
  assert.equal(clamped.stickToBottom, true);
});

test("cursor scroll target accounts for last content row and wrapper vertical padding", () => {
  assert.equal(findLastContentRow(4, row => ["a", "", "footer", ""][row] ? { translateToString: () => ["a", "", "footer", ""][row] } : null), 2);
  assert.equal(findLastContentRow(3, () => null), -1);
  assert.equal(resolveScrollTargetRow(1, 2, 4), 2);
  assert.equal(resolveScrollTargetRow(3, -1, 4), 3);
  assert.equal(resolveScrollTargetRow(99, 2, 4), 3);

  // Padding values from .terminal-surface-wrap (12px top + 16px bottom) must reach exact maxScroll.
  const scrollHeight = 2400 + 12 + 16;
  const clientHeight = 695;
  const maxScroll = scrollHeight - clientHeight;
  const lines = Array.from({ length: 120 }, (_, row) => row === 119 ? { translateToString: () => "status footer" } : row === 116 ? { translateToString: () => "prompt" } : { translateToString: () => "" });
  const lastContentRow = findLastContentRow(120, row => lines[row]);
  assert.equal(lastContentRow, 119);
  const targetRow = resolveScrollTargetRow(116, lastContentRow, 120);
  assert.equal(targetRow, 119);
  assert.equal(cursorScrollTop({
    screenHeight: 2400, rows: 120, cursorY: targetRow, scrollTop: 0, clientHeight, scrollHeight,
    paddingTop: 12, paddingBottom: 16,
  }), maxScroll, "footer row below cursorY must scroll to exact maxScroll with padding included");
  assert.equal(cursorScrollTop({
    screenHeight: 2400, rows: 120, cursorY: 119, scrollTop: 0, clientHeight, scrollHeight,
    paddingTop: 12, paddingBottom: 16,
  }), maxScroll, "0px truncated bottom offset");
  // Omitting padding keeps the previous behavior and scroll position.
  assert.equal(cursorScrollTop({
    screenHeight: 2400, rows: 120, cursorY: 50, scrollTop: 0, clientHeight: 600, scrollHeight: 2400,
  }), 420);
  assert.equal(cursorScrollTop({
    screenHeight: 2400, rows: 120, cursorY: 50, scrollTop: 420, clientHeight: 600, scrollHeight: 2400,
  }), 420);
  assert.equal(cursorScrollTop({
    screenHeight: 2400, rows: 120, cursorY: 119, scrollTop: 300, clientHeight: 600, scrollHeight: 2400,
  }), 1800);
});

test("follow resumes only when both wrapper bottom threshold and xterm baseY are satisfied", () => {
  const nearBottom = resolveWheelRoute(input({
    deltaY: 4,
    wrapScrollTop: 1000 - FOLLOW_BOTTOM_THRESHOLD + 1,
    xtermViewportY: 10,
    xtermBaseY: 10,
  }));
  assert.equal(nearBottom.stickToBottom, true, "within bottom threshold and xterm at baseY resumes follow");

  const wrapperBottomStillScrollback = resolveWheelRoute(input({
    deltaY: 4,
    wrapScrollTop: 990,
    xtermViewportY: 8,
    xtermBaseY: 10,
  }));
  assert.equal(wrapperBottomStillScrollback.stickToBottom, false, "xterm still in scrollback never resumes follow");

  const xtermBottomStillWrapperUp = resolveWheelRoute(input({
    deltaY: 4,
    wrapScrollTop: 600,
    xtermViewportY: 10,
    xtermBaseY: 10,
  }));
  assert.equal(xtermBottomStillWrapperUp.stickToBottom, false, "wrapper far from bottom never resumes follow");
});
