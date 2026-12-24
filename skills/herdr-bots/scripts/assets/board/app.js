"use strict";

(function () {
  const GROUPS = ["working", "needs_attention", "idle", "finished"];
  const state = {
    hostHome: null,
    workspaces: [],
    items: [],
    terminals: [],
    terminalsAvailable: false,
    scopeAll: false,
    activeView: "kanban",
    activeItemId: null,
    selectedTerminal: null,
    filePreview: new Map(),
    drafts: new Map(),
    openCards: new Set(),
    sseConnected: false,
  };

  const els = {
    hostHome: document.getElementById("host-home"),
    workspaces: document.getElementById("workspaces"),
    sseStatus: document.getElementById("sse-status"),
    pendingBadge: document.getElementById("pending-badge"),
    scopeAll: document.getElementById("scope-all"),
    tabKanban: document.getElementById("tab-kanban"),
    tabAsk: document.getElementById("tab-ask"),
    viewKanban: document.getElementById("view-kanban"),
    viewAsk: document.getElementById("view-ask"),
    askPending: document.getElementById("ask-pending"),
    askArchived: document.getElementById("ask-archived"),
    askPendingCount: document.getElementById("ask-pending-count"),
    askArchivedCount: document.getElementById("ask-archived-count"),
    drawer: document.getElementById("terminal-drawer"),
    drawerTitle: document.getElementById("drawer-title"),
    drawerSubtitle: document.getElementById("drawer-subtitle"),
    drawerLabels: document.getElementById("drawer-labels"),
    drawerOutput: document.getElementById("drawer-output"),
    drawerCopy: document.getElementById("drawer-copy"),
    drawerRefresh: document.getElementById("drawer-refresh"),
    drawerKill: document.getElementById("drawer-kill"),
    drawerRm: document.getElementById("drawer-rm"),
    drawerClose: document.getElementById("drawer-close"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.add("hidden"); }, 3200);
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function baseName(path) {
    const parts = String(path).split(/[\\/]/);
    return parts[parts.length - 1] || path;
  }

  async function api(path, options) {
    const init = Object.assign({ credentials: "same-origin", headers: {} }, options || {});
    if (init.body && typeof init.body !== "string") {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(init.body);
    }
    let response;
    try {
      response = await fetch(path, init);
    } catch (error) {
      toast("请求失败: " + error.message);
      throw error;
    }
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    if (!response.ok) {
      const message = data && data.error ? data.error : "HTTP " + response.status;
      toast(message);
      throw new Error(message);
    }
    return data;
  }

  function parseHashItem() {
    const match = /(?:^#|&)item=([^&]+)/.exec(window.location.hash || "");
    if (!match) return null;
    try { return decodeURIComponent(match[1]); } catch (_) { return match[1]; }
  }

  function updateHashItem() {
    const id = parseHashItem();
    if (id !== state.activeItemId) {
      state.activeItemId = id;
      renderAsk();
      if (id) {
        const card = document.querySelector('[data-item-id="' + cssEscape(id) + '"]');
        if (card) card.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  }

  function deliveryStatus(item) {
    return (item.delivery && item.delivery.status) || "pending";
  }

  function isPinned(item) {
    return item.status === "open" || deliveryStatus(item) === "delivery_failed";
  }

  function pendingCount() {
    return state.items.filter(isPinned).length;
  }

  function renderHeader() {
    els.hostHome.textContent = state.hostHome || "";
    els.workspaces.innerHTML = state.workspaces.map(function (workspace) {
      const label = workspace === state.hostHome ? workspace + " (主)" : workspace;
      return '<span class="workspace-chip" title="' + escapeHtml(workspace) + '">' + escapeHtml(label) + "</span>";
    }).join("");
    const count = pendingCount();
    els.pendingBadge.textContent = count + " 待处理";
    els.pendingBadge.classList.toggle("attention", count > 0);
    els.sseStatus.textContent = state.sseConnected ? "SSE 已连接" : "SSE 重连中";
    els.sseStatus.classList.toggle("online", state.sseConnected);
    els.sseStatus.classList.toggle("offline", !state.sseConnected);
    els.scopeAll.checked = state.scopeAll;
  }

  function visibleTerminals() {
    return state.terminals.filter(function (terminal) {
      return state.scopeAll || terminal.workspaceMatch;
    });
  }

  function renderKanban() {
    const terminals = visibleTerminals();
    GROUPS.forEach(function (group) {
      const list = terminals.filter(function (terminal) { return terminal.group === group; });
      const container = document.getElementById("group-" + group);
      const count = document.getElementById("count-" + group);
      if (!container || !count) return;
      count.textContent = String(list.length);
      if (list.length === 0) {
        container.innerHTML = '<div class="muted" style="padding:8px 4px">' +
          (state.terminalsAvailable ? "暂无终端" : "hc 不可用或暂无终端") + "</div>";
        return;
      }
      container.innerHTML = list.map(function (terminal) {
        const pills = [];
        if (terminal.labels && terminal.labels.bot) pills.push('<span class="pill">' + escapeHtml(terminal.labels.bot) + "</span>");
        if (terminal.labels && terminal.labels.role) pills.push('<span class="pill">' + escapeHtml(terminal.labels.role) + "</span>");
        if (terminal.labels && terminal.labels.team) pills.push('<span class="pill">' + escapeHtml(terminal.labels.team) + "</span>");
        if (terminal.labels && terminal.labels.scope) pills.push('<span class="pill">' + escapeHtml(terminal.labels.scope) + "</span>");
        if (terminal.labels && terminal.labels.mode) pills.push('<span class="pill">' + escapeHtml(terminal.labels.mode) + "</span>");
        if (terminal.labels && terminal.labels.delivery === "blocked") pills.push('<span class="pill warn">delivery=blocked</span>');
        if (terminal.status === "blocked") pills.push('<span class="pill warn">blocked</span>');
        if (terminal.workspaceMatch) pills.push('<span class="pill accent">当前工作区</span>');
        return '<article class="tcard" data-terminal-id="' + escapeHtml(terminal.address) + '">' +
          '<div class="tcard-title"><strong>' + escapeHtml(terminal.name || terminal.address) + "</strong>" +
          '<span class="pill">' + escapeHtml(terminal.address) + "</span></div>" +
          '<div class="meta"><span>' + escapeHtml(terminal.agent || "-") + "</span>" +
          "<span>" + escapeHtml(terminal.status || terminal.state) + "</span>" +
          (terminal.owner || terminal.labels && terminal.labels.owner ? "<span>owner=" + escapeHtml((terminal.labels && terminal.labels.owner) || terminal.owner) + "</span>" : "") +
          (terminal.parent ? "<span>parent=" + escapeHtml(terminal.parent) + "</span>" : "") +
          "</div>" +
          '<div class="meta">' + pills.join("") + "</div>" +
          "</article>";
      }).join("");
    });
    document.querySelectorAll(".tcard").forEach(function (card) {
      card.addEventListener("click", function () {
        openTerminalDrawer(card.getAttribute("data-terminal-id"));
      });
    });
  }

  async function refreshTerminals() {
    try {
      const data = await api("/api/terminals?scope=" + (state.scopeAll ? "all" : "current"));
      state.terminals = data.terminals || [];
      state.terminalsAvailable = Boolean(data.available);
      renderKanban();
    } catch (_) { /* toast already shown */ }
  }

  function applyTerminalSnapshot(data) {
    if (!data) return;
    state.terminals = data.terminals || [];
    state.terminalsAvailable = Boolean(data.available);
    renderKanban();
    if (state.selectedTerminal) {
      const current = state.terminals.find(function (t) { return t.address === state.selectedTerminal; });
      if (current) renderDrawerMeta(current);
    }
  }

  function renderDrawerMeta(terminal) {
    els.drawerTitle.textContent = (terminal.name ? terminal.name + " · " : "") + terminal.address;
    els.drawerSubtitle.textContent = [terminal.agent, terminal.group, terminal.status || terminal.state, terminal.cwd].filter(Boolean).join(" | ");
    const labels = Object.entries(terminal.labels || {});
    els.drawerLabels.innerHTML = labels.map(function (pair) {
      return '<span class="pill">' + escapeHtml(pair[0] + "=" + pair[1]) + "</span>";
    }).join("");
  }

  async function openTerminalDrawer(id) {
    const terminal = state.terminals.find(function (t) { return t.address === id; });
    if (!terminal) return;
    state.selectedTerminal = id;
    els.drawer.classList.remove("hidden");
    els.drawer.setAttribute("aria-hidden", "false");
    renderDrawerMeta(terminal);
    els.drawerOutput.textContent = "加载中…";
    await refreshDrawerOutput();
  }

  async function refreshDrawerOutput() {
    if (!state.selectedTerminal) return;
    try {
      const data = await api("/api/terminals/read?id=" + encodeURIComponent(state.selectedTerminal) + "&lines=200");
      els.drawerOutput.textContent = data.output || "(无输出)";
    } catch (error) {
      els.drawerOutput.textContent = "读取失败: " + error.message;
    }
  }

  function closeDrawer() {
    state.selectedTerminal = null;
    els.drawer.classList.add("hidden");
    els.drawer.setAttribute("aria-hidden", "true");
  }

  function fieldMarkup(field, index, draft) {
    const id = "field-" + index;
    const hasDraft = draft && Object.prototype.hasOwnProperty.call(draft, field.name);
    const draftValue = hasDraft ? draft[field.name] : field.defaultValue;
    const label = '<label class="field-label" for="' + id + '">' + escapeHtml(field.label || field.name) +
      (field.required ? ' <span class="hint">（必填）</span>' : "") +
      ' <span class="hint">' + escapeHtml(field.name) + "</span></label>";
    const required = field.required ? " required" : "";
    if (field.type === "textarea") {
      const value = typeof draftValue === "string" ? draftValue : "";
      return '<div class="field">' + label + '<textarea id="' + id + '" data-field="' + escapeHtml(field.name) + '" data-type="textarea"' + required + ">" + escapeHtml(value) + "</textarea></div>";
    }
    if (field.type === "select") {
      const options = ['<option value="">请选择…</option>'].concat((field.options || []).map(function (option) {
        const selected = draftValue === option ? " selected" : "";
        return '<option value="' + escapeHtml(option) + '"' + selected + ">" + escapeHtml(option) + "</option>";
      }));
      return '<div class="field">' + label + '<select id="' + id + '" data-field="' + escapeHtml(field.name) + '" data-type="select"' + required + ">" + options.join("") + "</select></div>";
    }
    if (field.type === "multiselect") {
      const defaults = Array.isArray(draftValue) ? draftValue : [];
      const checks = (field.options || []).map(function (option) {
        const checked = defaults.indexOf(option) >= 0 ? " checked" : "";
        return '<label><input type="checkbox" data-field="' + escapeHtml(field.name) + '" data-type="multiselect" value="' +
          escapeHtml(option) + '"' + checked + "> " + escapeHtml(option) + "</label>";
      }).join("");
      return '<div class="field">' + label + '<div class="check-group">' + checks + "</div></div>";
    }
    if (field.type === "boolean") {
      const checked = draftValue === true ? " checked" : "";
      return '<div class="field">' + label + '<label><input type="checkbox" id="' + id + '" data-field="' + escapeHtml(field.name) +
        '" data-type="boolean"' + checked + "> " + escapeHtml(field.label || field.name) + "</label></div>";
    }
    const value = typeof draftValue === "string" ? draftValue : "";
    return '<div class="field">' + label + '<input type="text" id="' + id + '" data-field="' + escapeHtml(field.name) +
      '" data-type="text" value="' + escapeHtml(value) + '"' + required + "></div>";
  }

  function captureFormDraft(form, fields) {
    const draft = {};
    const inputs = form.querySelectorAll("[data-field]");
    const values = new Map();
    inputs.forEach(function (input) {
      const name = input.getAttribute("data-field");
      if (!values.has(name)) values.set(name, []);
      values.get(name).push(input);
    });
    fields.forEach(function (field) {
      const nodes = values.get(field.name) || [];
      if (field.type === "boolean") {
        draft[field.name] = Boolean(nodes[0] && nodes[0].checked);
      } else if (field.type === "multiselect") {
        draft[field.name] = nodes.filter(function (node) { return node.checked; }).map(function (node) { return node.value; });
      } else if (nodes[0]) {
        draft[field.name] = nodes[0].value;
      }
    });
    return draft;
  }

  function collectAnswers(card) {
    const answers = {};
    const fields = Array.isArray(card._fields) ? card._fields : [];
    const inputs = card.querySelectorAll("[data-field]");
    const values = new Map();
    inputs.forEach(function (input) {
      const name = input.getAttribute("data-field");
      if (!values.has(name)) values.set(name, []);
      values.get(name).push(input);
    });
    for (const field of fields) {
      const nodes = values.get(field.name) || [];
      if (field.type === "boolean") {
        answers[field.name] = Boolean(nodes[0] && nodes[0].checked);
      } else if (field.type === "multiselect") {
        answers[field.name] = nodes.filter(function (node) { return node.checked; }).map(function (node) { return node.value; });
      } else if (field.type === "select") {
        const value = nodes[0] ? nodes[0].value : "";
        if (value !== "") answers[field.name] = value;
      } else {
        const value = nodes[0] ? nodes[0].value : "";
        if (field.required || value.trim() !== "") answers[field.name] = value;
      }
      if (field.required) {
        const value = answers[field.name];
        const missing = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
        if (missing) throw new Error("请填写必填字段: " + (field.label || field.name));
      }
    }
    return answers;
  }

  function formatValue(value) {
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "boolean") return value ? "true" : "false";
    return String(value === undefined || value === null ? "" : value);
  }

  function terminalOptionsHtml(item) {
    const options = ['<option value="">选择存活终端…</option>'];
    visibleTerminals().filter(function (terminal) {
      return terminal.state === "live" && !(terminal.labels && terminal.labels.kind === "board");
    }).forEach(function (terminal) {
      const selected = item.delivery && item.delivery.target === terminal.address ? " selected" : "";
      const label = (terminal.name ? terminal.name + " · " : "") + terminal.address;
      options.push('<option value="' + escapeHtml(terminal.address) + '"' + selected + ">" + escapeHtml(label) + "</option>");
    });
    return options.join("");
  }

  function renderItemCard(item) {
    const pinned = isPinned(item);
    const failed = deliveryStatus(item) === "delivery_failed";
    const active = state.activeItemId === item.id;
    const delivery = item.delivery || {};
    const meta = [
      item.bot || "-",
      item.role || "-",
      item.scope || "-",
      "replyTo=" + (item.replyTo || "-"),
      "workspace=" + baseName(item.home || ""),
    ];
    const pills = ['<span class="pill">' + escapeHtml(item.status) + "</span>"];
    pills.push('<span class="pill ' + (failed ? "danger" : delivery.status === "delivered" ? "ok" : "warn") + '">' + escapeHtml(delivery.status || "pending") + "</span>");
    if (delivery.target) pills.push('<span class="pill">→ ' + escapeHtml(delivery.target) + "</span>");

    const filesMarkup = (item.files || []).map(function (file, index) {
      const key = item.home + "|" + item.id + "|" + file;
      const preview = state.filePreview.has(key);
      return '<button class="btn file-btn" data-file="' + escapeHtml(file) + '" data-file-index="' + index + '">预览 ' + escapeHtml(baseName(file)) + "</button>" +
        (preview ? '<pre class="file-preview">' + escapeHtml(state.filePreview.get(key)) + "</pre>" : "");
    }).join("");

    let body = "";
    if (item.summary) body += '<p class="summary">' + escapeHtml(item.summary) + "</p>";
    if ((item.files || []).length) body += '<div class="files-row">' + filesMarkup + "</div>";

    if (item.status === "open") {
      const draft = state.drafts.get(item.home + "|" + item.id);
      const fields = (item.fields || []).map(function (field, index) {
        return fieldMarkup(field, index, draft);
      }).join("");
      body += '<form class="ask-form"><div class="form-grid">' + fields + "</div>" +
        '<div class="actions-row" style="margin-top:10px"><button type="submit" class="btn primary">提交回答并回传</button></div></form>';
    } else {
      const answers = item.answers || {};
      const rows = (item.fields || []).filter(function (field) {
        return Object.prototype.hasOwnProperty.call(answers, field.name);
      }).map(function (field) {
        return "<li><strong>" + escapeHtml(field.label || field.name) + "</strong>: " + escapeHtml(formatValue(answers[field.name])) + "</li>";
      }).join("");
      body += '<ul class="answers-list">' + (rows || "<li>(无答案)</li>") + "</ul>";
      body += '<div class="delivery-line">投递状态: ' + pills.join(" ") +
        (delivery.error ? ' <span class="error-text">' + escapeHtml(delivery.error) + "</span>" : "") + "</div>";
      body += '<div class="actions-row">' +
        '<button class="btn retry-delivery" data-action="retry">重试投递</button>' +
        '<select class="terminal-select forward-target">' + terminalOptionsHtml(item) + "</select>" +
        '<button class="btn forward-delivery" data-action="forward">转发到选中终端</button>' +
        "</div>";
    }

    const cardKey = item.home + "|" + item.id;
    const isOpen = active || item.status === "open" || state.openCards.has(cardKey);
    return '<details class="icard' + (pinned ? " pinned" : "") + (active ? " active" : "") + (failed ? " failed" : "") + '"' +
      ' data-item-id="' + escapeHtml(item.id) + '" data-home="' + escapeHtml(item.home) + '"' +
      (isOpen ? " open" : "") + ">" +
      '<summary><div class="icard-head"><div><h3>' + escapeHtml(item.title) + "</h3>" +
      '<div class="icard-meta"><span>' + escapeHtml(item.id) + "</span>" +
      meta.map(function (part) { return "<span>" + escapeHtml(part) + "</span>"; }).join("") + "</div></div>" +
      "<div>" + pills.join(" ") + "</div></div></summary>" +
      '<div class="icard-body">' + body + "</div></details>";
  }

  function renderAsk() {
    const pending = state.items.filter(isPinned);
    const archived = state.items.filter(function (item) { return !isPinned(item); });
    els.askPendingCount.textContent = String(pending.length);
    els.askArchivedCount.textContent = String(archived.length);
    els.askPending.innerHTML = pending.length
      ? pending.map(renderItemCard).join("")
      : '<div class="muted">暂无待处理问题。</div>';
    els.askArchived.innerHTML = archived.length
      ? archived.map(renderItemCard).join("")
      : '<div class="muted">暂无归档记录。</div>';
    bindAskEvents();
  }

  function bindAskEvents() {
    document.querySelectorAll(".ask-form").forEach(function (form) {
      const draftCard = form.closest(".icard");
      const draftItem = draftCard
        ? state.items.find(function (entry) {
          return entry.id === draftCard.getAttribute("data-item-id") && entry.home === draftCard.getAttribute("data-home");
        })
        : null;
      const saveDraft = function () {
        if (!draftCard || !draftItem) return;
        const fields = draftItem.fields || [];
        state.drafts.set(draftItem.home + "|" + draftItem.id, captureFormDraft(form, fields));
      };
      form.addEventListener("input", saveDraft);
      form.addEventListener("change", saveDraft);
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const card = form.closest(".icard");
        const id = card.getAttribute("data-item-id");
        const home = card.getAttribute("data-home");
        const item = state.items.find(function (entry) { return entry.id === id && entry.home === home; });
        if (!item) return;
        card._fields = item.fields || [];
        let answers;
        try { answers = collectAnswers(card); } catch (error) { toast(error.message); return; }
        const button = form.querySelector("button[type=submit]");
        if (button) button.disabled = true;
        try {
          const data = await api("/api/items/submit", { method: "POST", body: { home: home, id: id, answers: answers } });
          state.drafts.delete(home + "|" + id);
          if (data && data.item) updateItem(data.item);
          toast("已保存答案并开始投递");
          renderAsk();
        } catch (_) {
          if (button) button.disabled = false;
        }
      });
    });

    document.querySelectorAll(".file-btn").forEach(function (button) {
      button.addEventListener("click", async function (event) {
        event.preventDefault();
        event.stopPropagation();
        const card = button.closest(".icard");
        const id = card.getAttribute("data-item-id");
        const home = card.getAttribute("data-home");
        const file = button.getAttribute("data-file");
        const key = home + "|" + id + "|" + file;
        try {
          const data = await api("/api/items/file?home=" + encodeURIComponent(home) +
            "&id=" + encodeURIComponent(id) + "&path=" + encodeURIComponent(file));
          state.filePreview.set(key, data.content);
          renderAsk();
        } catch (_) { /* toast already shown */ }
      });
    });

    document.querySelectorAll(".retry-delivery").forEach(function (button) {
      button.addEventListener("click", async function (event) {
        event.preventDefault();
        event.stopPropagation();
        const card = button.closest(".icard");
        await deliverItem(card.getAttribute("data-home"), card.getAttribute("data-item-id"), null);
      });
    });

    document.querySelectorAll(".forward-delivery").forEach(function (button) {
      button.addEventListener("click", async function (event) {
        event.preventDefault();
        event.stopPropagation();
        const card = button.closest(".icard");
        const select = card.querySelector(".forward-target");
        const target = select ? select.value : "";
        if (!target) { toast("请先选择转发终端"); return; }
        await deliverItem(card.getAttribute("data-home"), card.getAttribute("data-item-id"), target);
      });
    });

    document.querySelectorAll(".icard summary").forEach(function (summary) {
      summary.addEventListener("click", function (event) {
        const card = summary.closest(".icard");
        if (event.target && event.target.closest("button")) return;
        const id = card.getAttribute("data-item-id");
        const key = card.getAttribute("data-home") + "|" + id;
        const details = card;
        if (details.open) state.openCards.add(key);
        else state.openCards.delete(key);
        if (state.activeItemId === id) state.activeItemId = null;
      });
    });
  }

  async function deliverItem(home, id, replyTo) {
    const body = { home: home, id: id };
    if (replyTo) body.replyTo = replyTo;
    try {
      const data = await api("/api/items/deliver", { method: "POST", body: body });
      if (data && data.item) updateItem(data.item);
      toast(replyTo ? "已转发并重新投递" : "已重新投递");
      renderAsk();
    } catch (_) { /* toast already shown */ }
  }

  function updateItem(item) {
    const index = state.items.findIndex(function (entry) {
      return entry.id === item.id && entry.home === item.home;
    });
    if (index >= 0) state.items[index] = item;
    else state.items.unshift(item);
    state.items.sort(function (a, b) {
      const created = String(b.createdAt).localeCompare(String(a.createdAt));
      return created || String(a.id).localeCompare(String(b.id));
    });
    renderHeader();
    renderAsk();
  }

  function applyItems(items) {
    if (!Array.isArray(items)) return;
    state.items = items.slice().sort(function (a, b) {
      const created = String(b.createdAt).localeCompare(String(a.createdAt));
      return created || String(a.id).localeCompare(String(b.id));
    });
    renderHeader();
    renderAsk();
  }

  function applyWorkspaces(data) {
    if (!data) return;
    if (typeof data.hostHome === "string") state.hostHome = data.hostHome;
    if (Array.isArray(data.workspaces)) state.workspaces = data.workspaces.slice();
    renderHeader();
  }

  function setView(view) {
    state.activeView = view;
    els.tabKanban.classList.toggle("active", view === "kanban");
    els.tabAsk.classList.toggle("active", view === "ask");
    els.viewKanban.classList.toggle("active", view === "kanban");
    els.viewAsk.classList.toggle("active", view === "ask");
  }

  function connectSSE() {
    if (typeof EventSource === "undefined") {
      state.sseConnected = false;
      renderHeader();
      return;
    }
    const source = new EventSource("/api/events");
    source.onopen = function () {
      state.sseConnected = true;
      renderHeader();
    };
    source.onerror = function () {
      state.sseConnected = false;
      renderHeader();
    };
    source.addEventListener("ready", function (event) {
      try { applyWorkspaces(JSON.parse(event.data)); } catch (_) { /* ignore */ }
    });
    source.addEventListener("workspaces", function (event) {
      try { applyWorkspaces(JSON.parse(event.data)); } catch (_) { /* ignore */ }
    });
    source.addEventListener("items", function (event) {
      try {
        const data = JSON.parse(event.data);
        applyItems(data.items);
      } catch (_) { /* ignore */ }
    });
    source.addEventListener("terminals", function (event) {
      try { applyTerminalSnapshot(JSON.parse(event.data)); } catch (_) { /* ignore */ }
    });
  }

  async function init() {
    state.activeItemId = parseHashItem();
    window.addEventListener("hashchange", updateHashItem);
    els.tabKanban.addEventListener("click", function () { setView("kanban"); });
    els.tabAsk.addEventListener("click", function () { setView("ask"); });
    els.scopeAll.addEventListener("change", function () {
      state.scopeAll = els.scopeAll.checked;
      renderHeader();
      renderKanban();
      if (state.scopeAll) refreshTerminals();
    });
    els.drawerClose.addEventListener("click", closeDrawer);
    els.drawerRefresh.addEventListener("click", refreshDrawerOutput);
    els.drawerCopy.addEventListener("click", async function () {
      if (!state.selectedTerminal) return;
      const command = "hc attach " + state.selectedTerminal;
      try {
        await navigator.clipboard.writeText(command);
        toast("已复制: " + command);
      } catch (_) {
        toast(command);
      }
    });
    els.drawerKill.addEventListener("click", async function () {
      if (!state.selectedTerminal) return;
      try {
        await api("/api/terminals/kill", { method: "POST", body: { id: state.selectedTerminal } });
        toast("已发送 kill");
        await refreshTerminals();
        await refreshDrawerOutput();
      } catch (_) { /* toast */ }
    });
    els.drawerRm.addEventListener("click", async function () {
      if (!state.selectedTerminal) return;
      try {
        await api("/api/terminals/rm", { method: "POST", body: { id: state.selectedTerminal } });
        toast("已发送 rm");
        closeDrawer();
        await refreshTerminals();
      } catch (_) { /* toast */ }
    });

    try {
      const ws = await api("/api/workspaces");
      applyWorkspaces(ws);
      const itemsData = await api("/api/items");
      applyWorkspaces(itemsData);
      applyItems(itemsData.items);
    } catch (_) { /* toast */ }
    await refreshTerminals();
    connectSSE();
    if (state.activeItemId) {
      setView("ask");
      updateHashItem();
    }
    setInterval(function () {
      if (!state.sseConnected) {
        refreshTerminals();
        api("/api/items").then(function (data) { applyItems(data.items); }).catch(function () {});
      }
    }, 5000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
