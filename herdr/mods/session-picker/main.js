// Native Claude + Codex session picker for Herdr (Ctrl+Space /).
// - Scoped to the current project folder by default (Tab cycles: This project -> Projects -> All + ~).
// - Preview is OFF by default; press Ctrl+p (or click Preview) to inspect the latest turns.
// - Press Ctrl+r (or click Rename) to save a custom title for any session (persisted locally).
// - Enter resumes in a new tab; Shift+Enter splits beside the current pane.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  spaces,
  focused,
  run,
  exec,
  home,
  appHome,
  readTextFile,
  theme,
  props,
  closeOverlay,
  checking,
  notify,
  shared,
  setShared,
} from "herdr";

const TITLES_KEY = "session-picker.titles";

function loadCustomTitles() {
  const val = shared(TITLES_KEY);
  return val && typeof val === "object" ? { ...val } : {};
}

function saveCustomTitles(map) {
  setShared(TITLES_KEY, map);
}

function normPath(p) {
  if (!p) return "";
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
}

function shortPath(p, homeDir) {
  const n = normPath(p);
  if (!n) return "";
  if (n === homeDir) return "~";
  if (n.startsWith(homeDir + "/")) return "~/" + n.slice(homeDir.length + 1);
  return n;
}

function isInside(child, parent) {
  const c = normPath(child);
  const p = normPath(parent);
  if (!c || !p) return false;
  return c === p || c.startsWith(p + "/");
}

function parseCodexIndex(text) {
  const names = new Map();
  if (!text) return names;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const d = JSON.parse(line);
      if (d.id && d.thread_name) names.set(d.id, d.thread_name);
    } catch {}
  }
  return names;
}

function isInternalNoise(s) {
  if (s.tool === "codex") {
    if (s.title === "Guardian review") return true;
    if (s.title.startsWith("The following is the Codex agent history")) return true;
  }
  return false;
}

function parseTsv(text, codexNames) {
  if (!text) return [];
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    const parts = line.split("\t");
    if (parts.length < 7) continue;
    const [epoch, display, tool, rawTitle, cwd, uuid, path] = parts;
    const date = (display || "").slice(0, 11).trim();
    const title = (tool === "codex" && codexNames?.get(uuid)) || rawTitle || "(untitled)";
    const row = {
      epoch: Number(epoch) || 0,
      date,
      tool: tool || "",
      title,
      cwd: normPath(cwd || ""),
      uuid: uuid || "",
      path: path || "",
    };
    if (!isInternalNoise(row)) rows.push(row);
  }
  return rows;
}

// Lightweight fuzzy/token score: higher is better, -1 means no match.
function fuzzyScore(query, haystack) {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const h = haystack.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  let total = 0;
  for (const tok of tokens) {
    const idx = h.indexOf(tok);
    if (idx !== -1) {
      total += idx === 0 ? 120 : 80 - Math.min(idx, 50);
      continue;
    }
    // Subsequence match fallback
    let qi = 0;
    let streak = 0;
    let sub = 0;
    for (let hi = 0; hi < h.length && qi < tok.length; hi++) {
      if (h[hi] === tok[qi]) {
        qi++;
        streak++;
        sub += 4 + streak * 2;
      } else {
        streak = 0;
      }
    }
    if (qi < tok.length) return -1;
    total += sub;
  }
  return total;
}

export default class SessionPicker extends View {
  init(_props, cx) {
    this.homeDir = normPath(home());
    this.projectDir = this.detectProjectDir();
    this.isProject = Boolean(this.projectDir && this.projectDir !== this.homeDir);

    this.sessions = [];
    this.customTitles = loadCustomTitles();
    this.scope = this.isProject ? "project" : "projects"; // "project" | "projects" | "all"
    this.filter = "";
    this.selected = 0;
    this.loading = true;
    this.refreshing = false;

    this.showPreview = false;
    this.previewCache = new Map(); // path -> { loading, turns, error }

    this.renamingUuid = null;
    this.renameInput = null;
    this.opening = false;
    this.heldMods = { control: false, shift: false };
    this.listScroll = ScrollHandle.new();

    this.input = InputState.new({ placeholder: "Filter sessions (fuzzy)…  Tab: scope · Ctrl+p: preview · Ctrl+r: rename" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.selected = 0;
      this.syncPreview(cx);
      cx.notify();
    });
    this.input.on("submit", () => {
      const mode = this.heldMods?.control ? "space" : this.heldMods?.shift ? "split" : "tab";
      this.openSelected(mode);
    });
    this.input.focus();

    if (!checking()) {
      cx.timer.after(40, () => this.input.focus());
      this.loadAndRefresh(cx);
    }
  }

  detectProjectDir() {
    const f = focused();
    if (f?.cwd) return normPath(f.cwd);
    const active = spaces().find((s) => s.active);
    if (active?.folder) return normPath(active.folder);
    return normPath(home());
  }

  loadAndRefresh(cx) {
    const cachePath = `${this.homeDir}/.cache/sesh-picker/index.tsv`;
    const codexIndexPath = `${this.homeDir}/.codex/session_index.jsonl`;
    const indexScript = `${this.homeDir}/linux_configs/tmux/sesh-picker/index.py`;
    const agyScript = `${appHome()}/mods/session-picker/agy_index.py`;

    const merge = (tsvRows, agyRows) =>
      [...tsvRows, ...agyRows].sort((a, b) => b.epoch - a.epoch);

    cx.spawn(async (cx) => {
      let codexNames = new Map();
      let agyRows = [];
      let tsvRows = [];

      const [ci, cached, agyRes] = await Promise.all([
        readTextFile(codexIndexPath).catch(() => null),
        readTextFile(cachePath).catch(() => null),
        exec("python3", [agyScript], { timeout: 5000 }).catch(() => null),
      ]);

      if (ci) codexNames = parseCodexIndex(ci);
      if (agyRes?.code === 0 && agyRes.stdout) {
        try { agyRows = JSON.parse(agyRes.stdout); } catch {}
      }
      if (cached) tsvRows = parseTsv(cached, codexNames);

      if (tsvRows.length > 0 || agyRows.length > 0) {
        this.sessions = merge(tsvRows, agyRows);
        this.loading = false;
        this.ensureNonEmptyDefaultScope();
        cx.notify();
      }

      this.refreshing = true;
      cx.notify();
      try {
        await exec("python3", [indexScript], { timeout: 15000 });
        const [fresh, freshCi] = await Promise.all([
          readTextFile(cachePath).catch(() => null),
          readTextFile(codexIndexPath).catch(() => null),
        ]);
        if (freshCi) codexNames = parseCodexIndex(freshCi);
        if (fresh) {
          tsvRows = parseTsv(fresh, codexNames);
          this.sessions = merge(tsvRows, agyRows);
          this.ensureNonEmptyDefaultScope();
        }
      } catch {}
      this.loading = false;
      this.refreshing = false;
      cx.notify();
    });
  }

  ensureNonEmptyDefaultScope() {
    if (this.scope === "project" && this.countForScope("project") === 0) {
      this.scope = this.countForScope("projects") > 0 ? "projects" : "all";
    } else if (this.scope === "projects" && this.countForScope("projects") === 0) {
      this.scope = "all";
    }
  }

  displayTitle(s) {
    return this.customTitles[s.uuid] || s.title;
  }

  inScope(s, scope) {
    if (scope === "project") return isInside(s.cwd, this.projectDir);
    if (scope === "projects") return s.cwd !== this.homeDir;
    return true;
  }

  countForScope(scope) {
    let n = 0;
    for (const s of this.sessions) {
      if (this.inScope(s, scope)) n++;
    }
    return n;
  }

  filteredSessions() {
    const scoped = this.sessions.filter((s) => this.inScope(s, this.scope));
    if (!this.filter.trim()) return scoped;
    const scored = [];
    for (const s of scoped) {
      const hay = `${this.displayTitle(s)} ${s.title} ${s.tool} ${shortPath(s.cwd, this.homeDir)} ${s.date}`;
      const score = fuzzyScore(this.filter, hay);
      if (score >= 0) scored.push({ s, score });
    }
    scored.sort((a, b) => b.score - a.score || b.s.epoch - a.s.epoch);
    return scored.map((x) => x.s);
  }

  cycleScope(cx) {
    const order = this.isProject ? ["project", "projects", "all"] : ["projects", "all"];
    const i = order.indexOf(this.scope);
    this.scope = order[(i + 1) % order.length];
    this.selected = 0;
    this.listScroll.scroll_to_item(0);
    this.syncPreview(cx);
    cx.notify();
  }

  setScope(scope, cx) {
    this.scope = scope;
    this.selected = 0;
    this.listScroll.scroll_to_item(0);
    this.input.focus();
    this.syncPreview(cx);
    cx.notify();
  }

  togglePreview(cx) {
    this.showPreview = !this.showPreview;
    if (this.showPreview) this.syncPreview(cx);
    this.input.focus();
    cx.notify();
  }

  syncPreview(cx) {
    if (!this.showPreview) return;
    const list = this.filteredSessions();
    const item = list[Math.min(this.selected, Math.max(0, list.length - 1))];
    if (!item || this.previewCache.has(item.path)) return;

    this.previewCache.set(item.path, { loading: true, turns: [], error: null });
    cx.notify();

    const script = `${appHome()}/mods/session-picker/preview.py`;
    cx.spawn(async (cx) => {
      try {
        const res = await exec("python3", [script, item.tool, item.path], { timeout: 10000 });
        if (res.code !== 0) {
          this.previewCache.set(item.path, { loading: false, turns: [], error: res.stderr || "Preview failed" });
        } else {
          const parsed = JSON.parse(res.stdout || "{}");
          this.previewCache.set(item.path, {
            loading: false,
            turns: parsed.turns || [],
            error: parsed.error || null,
          });
        }
      } catch (err) {
        this.previewCache.set(item.path, { loading: false, turns: [], error: String(err) });
      }
      cx.notify();
    });
  }

  startRename(cx) {
    const list = this.filteredSessions();
    const item = list[this.selected];
    if (!item) return;

    if (this.renameInput) {
      this.renameInput.release();
      this.renameInput = null;
    }
    this.renamingUuid = item.uuid;
    this.renameInput = InputState.new({
      value: this.displayTitle(item),
      placeholder: "Custom title (leave empty to reset)…",
    });
    this.renameInput.on("submit", (_e, cx) => this.commitRename(cx));
    this.renameInput.focus();
    cx.notify();
  }

  commitRename(cx) {
    if (!this.renamingUuid || !this.renameInput) return;
    const val = this.renameInput.value().trim();
    if (val) {
      this.customTitles[this.renamingUuid] = val;
    } else {
      delete this.customTitles[this.renamingUuid];
    }
    saveCustomTitles(this.customTitles);
    this.cancelRename(cx);
  }

  cancelRename(cx) {
    if (this.renameInput) {
      this.renameInput.release();
      this.renameInput = null;
    }
    this.renamingUuid = null;
    this.input.focus();
    cx.notify();
  }

  dismiss() {
    if (this.renameInput) {
      this.renameInput.release();
      this.renameInput = null;
    }
    const ov = props()?.overlay;
    if (ov) closeOverlay(ov);
  }

  openSession(item, mode = "tab") {
    if (!item || this.opening) return;
    this.opening = true;
    const argv =
      item.tool === "claude"
        ? ["claude", "--resume", item.uuid]
        : item.tool === "codex"
          ? ["codex", "resume", item.uuid]
          : item.tool === "agy"
            ? ["agy", "--resume", item.uuid]
            : null;
    if (!argv) {
      notify({ title: "Unknown tool", body: item.tool, level: "error" });
      return;
    }
    const folder = item.cwd || this.homeDir;
    const custom = this.customTitles[item.uuid];
    this.dismiss();
    if (mode === "split") {
      run("pane.split", { direction: "right", argv });
    } else if (mode === "space") {
      const args = { folder, argv };
      if (custom) args.tab = custom;
      run("space.new", args);
    } else {
      const args = { folder, argv };
      if (custom) args.name = custom;
      run("tab.new", args);
    }
  }

  openSelected(mode = "tab") {
    const list = this.filteredSessions();
    const item = list[Math.min(this.selected, Math.max(0, list.length - 1))];
    if (item) this.openSession(item, mode);
  }

  moveSelection(delta, listLen, cx) {
    if (listLen <= 0) return;
    this.selected = (this.selected + delta + listLen) % listLen;
    this.listScroll.scroll_to_item(this.selected);
    this.syncPreview(cx);
    cx.notify();
  }

  renderScopePill(t, id, label, count, cx) {
    const active = this.scope === id;
    return h_flex()
      .id(`scope-${id}`)
      .px(8)
      .py(3)
      .gap(5)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .bg(active ? t.selected : t.raised)
      .border_1()
      .border_color(active ? t.accent : t.border)
      .text_size(11)
      .hover((s) => s.bg(active ? t.selected : t.hover))
      .on_click((_e, cx) => this.setScope(id, cx))
      .child(div().text_color(active ? t.foreground : t.muted).font_semibold().child(label))
      .child(div().text_color(active ? t.accent : t.dim).child(String(count)));
  }

  renderPreview(t, item) {
    if (!item) {
      return v_flex()
        .flex_1()
        .h_full()
        .items_center()
        .justify_center()
        .text_color(t.dim)
        .child("Select a session to preview");
    }
    const entry = this.previewCache.get(item.path);
    return v_flex()
      .flex_1()
      .min_w(0)
      .h_full()
      .pl(12)
      .border_l(1)
      .border_color(t.border)
      .gap(8)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(8)
          .child(div().text_size(11).font_semibold().text_color(t.accent).child("Latest turns (newest first)"))
          .child(div().text_size(10.5).text_color(t.dim).truncate().child(shortPath(item.cwd, this.homeDir))),
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .gap(8)
          .pr(4)
          .when(!entry || entry.loading, (el) =>
            el.child(div().text_size(11.5).text_color(t.dim).child("Loading transcript…")),
          )
          .when(Boolean(entry?.error), (el) =>
            el.child(div().text_size(11.5).text_color(t.blocked).child(entry?.error || "")),
          )
          .when(Boolean(entry && !entry.loading && !entry.error && entry.turns.length === 0), (el) =>
            el.child(div().text_size(11.5).text_color(t.dim).child("No readable turns found.")),
          )
          .when(Boolean(entry && !entry.loading && entry.turns.length > 0), (el) =>
            el.children(
              (entry?.turns || []).map((turn, idx) => {
                const isUser = turn.role === "user";
                return v_flex()
                  .p(8)
                  .gap(4)
                  .rounded(7)
                  .bg(isUser ? t.selected : t.surface)
                  .border_1()
                  .border_color(isUser ? t.accent : t.border)
                  .child(
                    div()
                      .text_size(10)
                      .font_semibold()
                      .text_color(isUser ? t.accent : t.muted)
                      .child(isUser ? (idx === 0 ? "YOU · latest" : "YOU") : item.tool.toUpperCase()),
                  )
                  .child(
                    div()
                      .text_size(11.5)
                      .text_color(t.foreground)
                      .child(turn.text),
                  );
              }),
            ),
          ),
      );
  }

  render(cx) {
    const t = theme();
    const list = this.filteredSessions();
    const selIdx = list.length > 0 ? Math.min(this.selected, list.length - 1) : -1;
    const selectedItem = selIdx >= 0 ? list[selIdx] : null;
    const projectLabel = shortPath(this.projectDir, this.homeDir).split("/").pop() || "This folder";

    return v_flex()
      .id("session-picker")
      .size_full()
      .min_h(0)
      .p(16)
      .gap(10)
      .bg(t.popover)
      .text_size(12)
      .on_modifiers_changed((e) => {
        this.heldMods = e.modifiers ?? { control: false, shift: false };
      })
      .on_key_down((e, cx) => {
        const k = e.key;
        const mod = e.modifiers ?? {};

        if (this.renamingUuid) {
          if (k === "escape") {
            cx.stop_propagation();
            this.cancelRename(cx);
          }
          return;
        }

        if (k === "escape") {
          cx.stop_propagation();
          this.dismiss();
          return;
        }
        if (k === "tab") {
          cx.stop_propagation();
          this.cycleScope(cx);
          return;
        }
        if (k === "down" || (k === "j" && mod.control) || (k === "n" && mod.control)) {
          cx.stop_propagation();
          this.moveSelection(1, list.length, cx);
          return;
        }
        if (k === "up" || (k === "k" && mod.control)) {
          cx.stop_propagation();
          this.moveSelection(-1, list.length, cx);
          return;
        }
        if (k === "p" && mod.control) {
          cx.stop_propagation();
          this.togglePreview(cx);
          return;
        }
        if (k === "r" && mod.control) {
          cx.stop_propagation();
          this.startRename(cx);
          return;
        }
        if (k === "enter" && mod.control) {
          cx.stop_propagation();
          this.openSelected("space");
          return;
        }
        if (k === "enter" && mod.shift) {
          cx.stop_propagation();
          this.openSelected("split");
        }
      })
      // Header
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(8)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .child(div().text_size(14.5).font_semibold().text_color(t.foreground).child("Resume Session"))
              .when(this.refreshing, (el) =>
                el.child(div().text_size(10.5).text_color(t.dim).child("refreshing…")),
              ),
          )
          .child(
            h_flex()
              .items_center()
              .gap(6)
              .child(
                div()
                  .id("btn-new-space")
                  .px(8)
                  .py(3)
                  .rounded(5)
                  .bg(t.raised)
                  .border_1()
                  .border_color(t.border)
                  .text_size(11)
                  .text_color(t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click(() => this.openSelected("space"))
                  .child("New space (Ctrl+Enter)"),
              )
              .child(
                div()
                  .id("btn-rename")
                  .px(8)
                  .py(3)
                  .rounded(5)
                  .bg(t.raised)
                  .border_1()
                  .border_color(t.border)
                  .text_size(11)
                  .text_color(t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click((_e, cx) => this.startRename(cx))
                  .child("Rename (Ctrl+r)"),
              )
              .child(
                div()
                  .id("btn-preview")
                  .px(8)
                  .py(3)
                  .rounded(5)
                  .bg(this.showPreview ? t.selected : t.raised)
                  .border_1()
                  .border_color(this.showPreview ? t.accent : t.border)
                  .text_size(11)
                  .text_color(this.showPreview ? t.accent : t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click((_e, cx) => this.togglePreview(cx))
                  .child(this.showPreview ? "Preview: On (Ctrl+p)" : "Preview (Ctrl+p)"),
              )
              .child(
                div()
                  .id("sp-esc")
                  .px(6)
                  .py(3)
                  .rounded(5)
                  .text_size(11)
                  .text_color(t.dim)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click(() => this.dismiss())
                  .child("Esc"),
              ),
          ),
      )
      // Scope pills
      .child(
        h_flex()
          .items_center()
          .gap(6)
          .when(this.isProject, (el) =>
            el.child(this.renderScopePill(t, "project", projectLabel, this.countForScope("project"), cx)),
          )
          .child(this.renderScopePill(t, "projects", "Projects", this.countForScope("projects"), cx))
          .child(this.renderScopePill(t, "all", "All (+ ~)", this.countForScope("all"), cx))
          .child(div().flex_1())
          .child(div().text_size(10.5).text_color(t.dim).child("Tab: scope · Enter: tab · Ctrl+Enter: space · Shift+Enter: split")),
      )
      // Search or Rename bar
      .when(!this.renamingUuid, (el) =>
        el.child(
          h_flex()
            .h(34)
            .flex_none()
            .px(10)
            .gap(8)
            .items_center()
            .rounded(8)
            .border_1()
            .border_color(t.accent)
            .bg(t.background)
            .child(svg("mods/workspace-chrome/search.svg").size(14).text_color(t.dim))
            .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground)),
        ),
      )
      .when(Boolean(this.renamingUuid && this.renameInput), (el) =>
        el.child(
          h_flex()
            .h(34)
            .flex_none()
            .px(10)
            .gap(8)
            .items_center()
            .rounded(8)
            .border_1()
            .border_color(t.working)
            .bg(t.background)
            .child(div().text_size(11).font_semibold().text_color(t.working).child("Rename:"))
            .child(Input.new(this.renameInput).flex_1().h_full().text_size(12.5).text_color(t.foreground))
            .child(div().text_size(10.5).text_color(t.dim).child("Enter save · Esc cancel")),
        ),
      )
      // Body: session list (+ optional preview pane)
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .gap(12)
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .min_h(0)
              .overflow_y_scrollbar()
              .track_scroll(this.listScroll)
              .gap(3)
              .when(this.loading && list.length === 0, (el) =>
                el.child(div().p(12).text_color(t.dim).child("Loading sessions…")),
              )
              .when(!this.loading && list.length === 0, (el) =>
                el.child(
                  div()
                    .p(12)
                    .text_color(t.dim)
                    .child("No matching sessions in this scope — press Tab to widen."),
                ),
              )
              .children(
                list.slice(0, 150).map((s, idx) => {
                  const isSel = idx === selIdx;
                  const isCustom = Boolean(this.customTitles[s.uuid]);
                  const toolColor = s.tool === "claude" ? t.working : s.tool === "agy" ? t.done : t.accent;
                  return h_flex()
                    .id(`sess-${idx}`)
                    .px(10)
                    .py(7)
                    .gap(8)
                    .rounded(7)
                    .items_center()
                    .cursor_pointer()
                    .bg(isSel ? t.selected : "#00000000")
                    .border_1()
                    .border_color(isSel ? t.accent : "#00000000")
                    .hover((st) => st.bg(isSel ? t.selected : t.hover))
                    .on_click((_e, cx) => {
                      if (this.selected === idx) {
                        this.openSession(s, "tab");
                      } else {
                        this.selected = idx;
                        this.syncPreview(cx);
                        cx.notify();
                      }
                    })
                    .child(
                      div()
                        .px(5)
                        .py(1)
                        .rounded(4)
                        .flex_none()
                        .bg(t.raised)
                        .text_size(10)
                        .font_semibold()
                        .text_color(toolColor)
                        .child(s.tool),
                    )
                    .when(isCustom, (el) =>
                      el.child(div().w(5).h(5).rounded(3).bg(t.done).flex_none()),
                    )
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .text_color(isSel ? t.foreground : t.muted)
                        .when(isSel, (el) => el.font_semibold())
                        .child(this.displayTitle(s)),
                    )
                    .when(this.scope !== "project" && !this.showPreview, (el) =>
                      el.child(
                        div()
                          .max_w(180)
                          .truncate()
                          .text_size(10.5)
                          .text_color(t.dim)
                          .child(shortPath(s.cwd, this.homeDir)),
                      ),
                    )
                    .child(
                      div()
                        .flex_none()
                        .text_size(10.5)
                        .text_color(t.dim)
                        .child(s.date),
                    );
                }),
              ),
          )
          .when(this.showPreview, (el) => el.child(this.renderPreview(t, selectedItem))),
      );
  }
}
