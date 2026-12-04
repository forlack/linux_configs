// Quota usage (% remaining) popup for Claude Code, Codex, and Antigravity (agy).

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, appHome, theme, props, closeOverlay, checking, shared, setShared } from "herdr";

const CACHE_KEY = "quota.cache";

function loadCache() {
  const val = shared(CACHE_KEY);
  return val && typeof val === "object" ? val : null;
}

function saveCache(data) {
  setShared(CACHE_KEY, data);
}

function barColor(t, left) {
  if (left < 25) return "#c47176"; // muted gray-red
  if (left < 50) return "#b59f6b"; // muted gray-yellow
  return t.muted;                  // neutral gray
}

export default class QuotaPopup extends View {
  init(_props, cx) {
    this.data = loadCache();
    this.loading = !this.data;
    this.refreshing = false;
    this.handle = cx.focus_handle();
    this.handle.focus();

    if (!checking()) {
      cx.timer.after(30, () => this.handle.focus());
      this.refresh(cx);
    }
  }

  refresh(cx) {
    if (this.refreshing) return;
    this.refreshing = true;
    cx.notify();

    const script = `${appHome()}/mods/quota-popup/fetch_quota.py`;
    cx.spawn(async (cx) => {
      try {
        const res = await exec("python3", [script], { timeout: 15000 });
        if (res.code === 0 && res.stdout) {
          this.data = JSON.parse(res.stdout);
          saveCache(this.data);
        }
      } catch {}
      this.loading = false;
      this.refreshing = false;
      cx.notify();
    });
  }

  dismiss() {
    const ov = props()?.overlay;
    if (ov) closeOverlay(ov);
  }

  renderAgent(t, agent) {
    const bars = agent.bars || [];
    return v_flex()
      .p(10)
      .gap(7)
      .rounded(8)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .child(
        h_flex()
          .items_center()
          .gap(7)
          .child(image(agent.icon).w(15).h(15).flex_none())
          .child(div().font_semibold().text_size(12.5).text_color(t.foreground).child(agent.name)),
      )
      .when(Boolean(agent.error), (el) =>
        el.child(div().text_size(11).text_color(t.dim).child(agent.error)),
      )
      .children(
        bars.map((b) => {
          const pct = Math.max(0, Math.min(100, b.left ?? 0));
          const col = barColor(t, pct);
          return v_flex()
            .gap(3)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .gap(6)
                .child(div().text_size(11).text_color(t.muted).child(b.label))
                .child(
                  h_flex()
                    .items_center()
                    .gap(6)
                    .when(Boolean(b.reset), (el) =>
                      el.child(div().text_size(10).text_color(t.dim).child(b.reset)),
                    )
                    .child(div().text_size(11.5).font_semibold().text_color(col).child(`${pct}% left`)),
                ),
            )
            .child(
              div()
                .w_full()
                .h(5)
                .rounded(3)
                .bg(t.raised)
                .overflow_hidden()
                .child(div().h_full().rounded(3).bg(col).w(Math.max(2, Math.round((pct / 100) * 308)))),
            );
        }),
      );
  }

  render(cx) {
    const t = theme();
    const agents = this.data?.agents || [];

    return v_flex()
      .id("quota-popup")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          cx.stop_propagation();
          this.dismiss();
        } else if (e.key_char === "r") {
          cx.stop_propagation();
          this.refresh(cx);
        }
      })
      .size_full()
      .min_h(0)
      .p(14)
      .gap(10)
      .bg(t.popover)
      .text_size(12)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(8)
          .child(
            h_flex()
              .items_center()
              .gap(6)
              .child(div().font_semibold().text_size(13.5).text_color(t.foreground).child("Agent Quota"))
              .when(this.refreshing, (el) =>
                el.child(div().text_size(10.5).text_color(t.dim).child("updating…")),
              ),
          )
          .child(
            h_flex()
              .items_center()
              .gap(5)
              .child(
                div()
                  .id("quota-refresh")
                  .px(7)
                  .py(2)
                  .rounded(5)
                  .bg(t.raised)
                  .border_1()
                  .border_color(t.border)
                  .text_size(11)
                  .text_color(t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click((_e, cx) => this.refresh(cx))
                  .child("Refresh"),
              )
              .child(
                div()
                  .id("quota-esc")
                  .px(6)
                  .py(2)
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
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .gap(8)
          .when(this.loading && agents.length === 0, (el) =>
            el.child(div().p(10).text_color(t.dim).child("Fetching quota…")),
          )
          .children(agents.map((a) => this.renderAgent(t, a))),
      );
  }
}
