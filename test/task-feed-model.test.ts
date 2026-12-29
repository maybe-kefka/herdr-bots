import assert from "node:assert/strict";
import test from "node:test";
import {
  filterTasks, groupTaskHandlers, handlerKey, handlerWorkspaceLabels, layoutTaskFeed, TASK_FILTERS, taskAttachments,
  taskFeedColumnCount, taskOwner, taskOwnerLabel, taskPrimaryImage, taskStatusMeta,
  taskTimelineEventCount,
} from "../dist/board-ui/entities/task/model.js";
import type { TaskRecord } from "../dist/board/shared/tasks.js";
import type { TaskHandlerCatalogPayload } from "../dist/board/shared/task-handlers.js";
import {
  buildTaskAttachmentStorageName, inferTaskAttachmentMime, isAllowedTaskAttachmentMime,
  isStoredTaskAttachmentName, MAX_TASK_ATTACHMENT_BYTES, MAX_TASK_ATTACHMENTS, taskAttachmentRefs,
  validateTaskAttachmentMeta, validateTaskAttachmentSize,
} from "../dist/board/shared/task-attachments.js";

function task(overrides: Partial<TaskRecord> & { id: string }): TaskRecord {
  const now = "2025-01-01T00:00:00.000Z";
  return {
    title: `Task ${overrides.id}`,
    prompt: "Do the thing",
    summary: "",
    scope: null,
    workspace: "/ws/default",
    cwd: "/ws/default",
    status: "working",
    ownerEpoch: 1,
    roles: [{
      id: "owner-1", role: "owner", epoch: 1, name: "supervisor", workspace: "/ws/default",
      session: "resident", terminalId: "t100", active: true, assignedAt: now,
    }],
    timeline: [{
      id: "ev-1", taskId: overrides.id, at: now, kind: "created",
      title: "Task", prompt: "Do the thing",
    }],
    files: [],
    artifacts: [],
    subtasks: [],
    parentTaskId: null,
    source: "board",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test("task attachment helpers enforce names, mimes, sizes and storage layout", () => {
  assert.equal(MAX_TASK_ATTACHMENT_BYTES, 5 * 1024 * 1024);
  assert.equal(MAX_TASK_ATTACHMENTS, 6);
  assert.equal(isAllowedTaskAttachmentMime("image/png"), true);
  assert.equal(isAllowedTaskAttachmentMime("text/markdown"), true);
  assert.equal(isAllowedTaskAttachmentMime("text/html"), false);
  assert.equal(isAllowedTaskAttachmentMime("image/svg+xml"), false);
  assert.equal(inferTaskAttachmentMime("att1-shot.PNG"), "image/png");
  assert.equal(inferTaskAttachmentMime("att2-notes.md"), "text/markdown");
  assert.equal(inferTaskAttachmentMime("att3-readme.txt"), "text/plain");
  assert.equal(inferTaskAttachmentMime("att4-data.json"), "application/json");
  assert.equal(inferTaskAttachmentMime("att5-run.exe"), null);

  const accepted = validateTaskAttachmentMeta("screen shot.png", "image/png");
  assert.deepEqual(accepted, { ok: true, name: "screen shot.png", mime: "image/png" });
  for (const [name, status] of [
    ["../evil.txt", 400],
    ["nested/evil.txt", 400],
    ["nested\\evil.txt", 400],
    ["/etc/passwd", 400],
    [".hidden", 400],
    ["evil\0.txt", 400],
    ["   ", 400],
    ["", 400],
  ] as const) {
    const result = validateTaskAttachmentMeta(name, "text/plain");
    assert.equal(result.ok, false, name);
    if (!result.ok) assert.equal(result.status, status, name);
  }
  const html = validateTaskAttachmentMeta("page.html", "text/html");
  assert.equal(html.ok, false);
  if (!html.ok) assert.equal(html.status, 415);

  assert.equal(validateTaskAttachmentSize(10, { count: 0, totalBytes: 0 }).ok, true);
  const tooBig = validateTaskAttachmentSize(MAX_TASK_ATTACHMENT_BYTES + 1, { count: 0, totalBytes: 0 });
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) assert.equal(tooBig.status, 413);
  const tooMany = validateTaskAttachmentSize(10, { count: MAX_TASK_ATTACHMENTS, totalBytes: 0 });
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.equal(tooMany.status, 400);
  const tooMuchTotal = validateTaskAttachmentSize(10, { count: 1, totalBytes: 8 * 1024 * 1024 - 5 });
  assert.equal(tooMuchTotal.ok, false);
  if (!tooMuchTotal.ok) assert.equal(tooMuchTotal.status, 413);

  assert.equal(buildTaskAttachmentStorageName(0, "screen shot.png", "image/png"), "att1-screen-shot.png");
  assert.equal(buildTaskAttachmentStorageName(1, "notes.md", "text/markdown"), "att2-notes.md");
  assert.equal(buildTaskAttachmentStorageName(2, "README", "text/plain"), "att3-README.txt");
  assert.equal(buildTaskAttachmentStorageName(9, "报告.png", "image/png"), "att10-file.png");

  assert.equal(isStoredTaskAttachmentName("att1-screen-shot.png"), true);
  assert.equal(isStoredTaskAttachmentName("../att1-x.png"), false);
  assert.equal(isStoredTaskAttachmentName("att1-x/../../etc"), false);
  assert.equal(isStoredTaskAttachmentName("plain.png"), false);
  assert.deepEqual(taskAttachmentRefs([
    "/workspace/readme.md", "att1-screen-shot.png", "att2-notes.md", "notes/att3.txt",
  ]), ["att1-screen-shot.png", "att2-notes.md"]);
});

test("task feed filters, status metadata, owner labels and attachment projections stay consistent", () => {
  assert.deepEqual(TASK_FILTERS.map(entry => [entry.key, entry.label]), [
    ["all", "全部"], ["waiting", "待审批"], ["live", "进行中"], ["done", "已完成"],
  ]);
  const tasks = [
    task({ id: "t-working", status: "working" }),
    task({ id: "t-waiting", status: "waiting" }),
    task({ id: "t-done", status: "done" }),
  ];
  assert.deepEqual(filterTasks(tasks, "all").map(entry => entry.id), ["t-working", "t-waiting", "t-done"]);
  assert.deepEqual(filterTasks(tasks, "live").map(entry => entry.id), ["t-working"]);
  assert.deepEqual(filterTasks(tasks, "waiting").map(entry => entry.id), ["t-waiting"]);
  assert.deepEqual(filterTasks(tasks, "done").map(entry => entry.id), ["t-done"]);
  assert.equal(taskStatusMeta("waiting").label, "待审批");
  assert.equal(taskStatusMeta("working").label, "进行中");
  assert.equal(taskStatusMeta("done").label, "已完成");
  for (const status of ["working", "waiting", "done"] as const) {
    assert.ok(taskStatusMeta(status).dot.length > 0);
  }

  const owned = task({
    id: "t-owner",
    workspace: "/repos/alpha",
    roles: [{
      id: "owner-1", role: "owner", epoch: 2, name: "supervisor", workspace: "/repos/alpha",
      session: "resident", terminalId: "t123", active: true, assignedAt: "2025-01-01T00:00:00.000Z",
    }],
    timeline: [
      { id: "e1", taskId: "t-owner", at: "2025-01-01T00:00:00.000Z", kind: "created", title: "Owned", prompt: "x" },
      { id: "e2", taskId: "t-owner", at: "2025-01-01T00:00:01.000Z", kind: "status", status: "working", previous: "waiting" },
    ],
    files: ["/cli/absolute.md", "att1-shot-one.png", "att2-notes.md"],
  });
  const owner = taskOwner(owned);
  assert.equal(owner?.name, "supervisor");
  assert.equal(taskOwnerLabel(owner!), "alpha / supervisor");
  assert.equal(taskTimelineEventCount(owned), 2);
  const attachments = taskAttachments(owned);
  assert.deepEqual(attachments.map(entry => [entry.name, entry.mime, entry.isImage]), [
    ["att1-shot-one.png", "image/png", true],
    ["att2-notes.md", "text/markdown", false],
  ]);
  assert.equal(attachments[0].url, "/api/tasks/t-owner/files/att1-shot-one.png");
  assert.equal(attachments[1].url, "/api/tasks/t-owner/files/att2-notes.md");
  assert.equal(taskPrimaryImage(owned)?.name, "att1-shot-one.png");
  assert.equal(taskPrimaryImage(task({ id: "t-plain", files: ["att1-notes.md"] })), null);
});

test("masonry feed uses shortest columns for wide and narrow viewports without dead rows", () => {
  assert.equal(taskFeedColumnCount(1600), 4);
  assert.equal(taskFeedColumnCount(1000), 3);
  assert.equal(taskFeedColumnCount(700), 2);
  assert.equal(taskFeedColumnCount(400), 1);

  const tasks = [
    task({ id: "img-0", files: ["att1-a.png"] }),
    task({ id: "txt-1" }),
    task({ id: "txt-2" }),
    task({ id: "txt-3" }),
    task({ id: "img-4", files: ["att1-b.png"] }),
    task({ id: "txt-5" }),
  ];
  const wide = layoutTaskFeed(tasks, 1600);
  assert.equal(wide.columnCount, 4);
  assert.deepEqual(wide.columns.map(column => column.map(entry => entry.id)), [
    ["img-0"], ["txt-1", "img-4"], ["txt-2", "txt-5"], ["txt-3"],
  ]);
  const heights = wide.columns.map(column => column.reduce((sum, entry) => sum + (taskPrimaryImage(entry) ? 310 : 165), 0));
  assert.deepEqual(heights, [310, 475, 330, 165]);
  assert.ok(Math.max(...heights) - Math.min(...heights) <= 310, "shortest-column packing keeps heights close");

  const narrow = layoutTaskFeed(tasks, 700);
  assert.equal(narrow.columnCount, 2);
  assert.deepEqual(narrow.columns.map(column => column.map(entry => entry.id)), [
    ["img-0", "txt-3", "txt-5"],
    ["txt-1", "txt-2", "img-4"],
  ]);
  const fewer = layoutTaskFeed(tasks.slice(0, 2), 1600);
  assert.equal(fewer.columnCount, 4);
  assert.equal(fewer.columns.length, 4);
  assert.deepEqual(fewer.columns.map(column => column.length), [1, 1, 0, 0]);
  assert.deepEqual(layoutTaskFeed([], 1600).columns, [[], [], [], []]);
});

test("handler labels disambiguate exact basename matches across all registered workspaces", () => {
  const paths = ["/projects/console", "C:\\archive\\console", "/projects/Console", "/projects/tools/"];
  const labels = handlerWorkspaceLabels(paths.map((path, index) => ({
    path, isDefault: index === 0, ownHandlers: [], defaultFallbackHandlers: [],
  })));
  assert.deepEqual(labels.get(paths[0]), { name: "console", isDefault: true, path: "/projects/console" });
  assert.deepEqual(labels.get(paths[1]), { name: "console", isDefault: false, path: "C:\\archive\\console" });
  assert.deepEqual(labels.get(paths[2]), { name: "Console", isDefault: false, path: null });
  assert.deepEqual(labels.get(paths[3]), { name: "tools", isDefault: false, path: null });
});

test("handler catalog groups handlers under the default workspace first and keeps duplicate names distinct", () => {
  const defaults = [
    { name: "router", workspace: "/ws/alpha", origin: "default", session: "per-task", capabilities: ["routing"], mode: "ro", description: "Alpha router" },
    { name: "supervisor", workspace: "/ws/alpha", origin: "default", session: "resident", capabilities: ["software-dev"], mode: "rw", description: "Alpha supervisor" },
  ] as const;
  const payload: TaskHandlerCatalogPayload = {
    defaultWorkspace: "/ws/alpha",
    workspaces: [
      { path: "/ws/alpha", isDefault: true, ownHandlers: defaults, defaultFallbackHandlers: [] },
      {
        path: "/ws/beta", isDefault: false, defaultFallbackHandlers: defaults,
        ownHandlers: [
          { name: "router", workspace: "/ws/beta", origin: "workspace", session: "resident", capabilities: ["routing"], mode: "ro", description: "Beta router" },
          { name: "reviewer", workspace: "/ws/beta", origin: "workspace", session: "per-task", capabilities: ["code-review"], mode: "ro", description: "Beta reviewer" },
        ],
      },
      { path: "/ws/empty", isDefault: false, ownHandlers: [], defaultFallbackHandlers: defaults },
    ],
  };
  const grouped = groupTaskHandlers(payload);
  assert.equal(grouped.defaultWorkspace, "/ws/alpha");
  assert.deepEqual(grouped.defaultHandlers.map(handlerKey), ["/ws/alpha::router", "/ws/alpha::supervisor"]);
  assert.deepEqual(grouped.otherGroups.map(group => group.path), ["/ws/beta", "/ws/empty"]);
  assert.deepEqual(grouped.otherGroups[1].ownHandlers, []);
  assert.deepEqual(grouped.otherGroups[1].defaultFallbackHandlers, defaults);
  assert.deepEqual(grouped.otherGroups[0].ownHandlers.map(handlerKey), ["/ws/beta::router", "/ws/beta::reviewer"]);
  assert.notEqual(handlerKey(grouped.defaultHandlers[0]), handlerKey(grouped.otherGroups[0].ownHandlers[0]));

  const withoutDefault: TaskHandlerCatalogPayload = {
    defaultWorkspace: "/ws/alpha",
    workspaces: [
      { path: "/ws/alpha", isDefault: true, ownHandlers: [], defaultFallbackHandlers: [] },
      { ...payload.workspaces[1], defaultFallbackHandlers: [] },
    ],
  };
  const second = groupTaskHandlers(withoutDefault);
  assert.deepEqual(second.defaultHandlers, []);
  assert.deepEqual(second.otherGroups[0].ownHandlers.map(entry => entry.name), ["router", "reviewer"]);
  assert.deepEqual(groupTaskHandlers(null), { defaultWorkspace: null, defaultHandlers: [], otherGroups: [] });
});
