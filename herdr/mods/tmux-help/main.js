// Cheatsheet dialog for Ctrl+Space prefix bindings (opened via Ctrl+Space ? or h).

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, checking } from "herdr";

const GROUPS = [
  {
    title: "Tabs",
    items: [
      ["c", "New tab (cwd)"],
      ["n / p", "Next / prev tab"],
      ["1-9", "Select tab"],
      [",", "Rename tab"],
      ["&", "Close tab"],
      ["Alt+j / k", "Prev / next (no prefix)"],
    ],
  },
  {
    title: "Panes",
    items: [
      ["\\ / -", "Split right / down"],
      ["h j k l", "Focus pane"],
      ["Arrows", "Resize pane"],
      ["{ / }", "Swap pane"],
      ["z / x", "Zoom / close pane"],
    ],
  },
  {
    title: "Popups & Tools",
    items: [
      ["f", "Toggle scratchpad"],
      ["b / e", "btop / yazi popup"],
      ["/", "Resume session"],
      ["w / s", "Space & tab picker"],
      [":", "Command palette"],
      ["?", "This help"],
      ["Ctrl+Space", "Send to terminal"],
    ],
  },
];

export default class TmuxHelp extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (!checking()) cx.timer.after(30, () => this.handle.focus());
  }

  dismiss() {
    const ov = props()?.overlay;
    if (ov) closeOverlay(ov);
  }

  render() {
    const t = theme();
    return v_flex()
      .id("tmux-help")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape" || e.key_char === "q" || e.key_char === "?") {
          cx.stop_propagation();
          this.dismiss();
        }
      })
      .size_full()
      .p(18)
      .gap(14)
      .bg(t.popover)
      .text_size(12)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .pb(8)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .child(
                div()
                  .px(7)
                  .py(2)
                  .rounded(5)
                  .bg(t.accent)
                  .text_color(t.accent_foreground)
                  .font_semibold()
                  .text_size(11)
                  .child("Ctrl+Space"),
              )
              .child(div().font_semibold().text_size(14).text_color(t.foreground).child("Prefix Keybinds")),
          )
          .child(
            div()
              .id("tmux-help-esc")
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
      )
      .child(
        h_flex()
          .flex_1()
          .gap(16)
          .children(
            GROUPS.map((g) =>
              v_flex()
                .flex_1()
                .gap(5)
                .child(
                  div()
                    .text_size(10.5)
                    .font_semibold()
                    .text_color(t.accent)
                    .pb(2)
                    .child(g.title),
                )
                .children(
                  g.items.map(([key, desc]) =>
                    h_flex()
                      .items_center()
                      .justify_between()
                      .gap(8)
                      .child(
                        div()
                          .px(5)
                          .py(1)
                          .rounded(4)
                          .bg(t.raised)
                          .border_1()
                          .border_color(t.border)
                          .text_size(11)
                          .text_color(t.foreground)
                          .child(key),
                      )
                      .child(div().text_size(11.5).text_color(t.muted).truncate().child(desc)),
                  ),
                ),
            ),
          ),
      );
  }
}
