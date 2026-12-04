// Draggable titlebar for floating terminal popups (Scratchpad, btop, yazi).
// Props: { terminal, title?, hint?, sharedKey?, killOnClose?, overlay }

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { terminals, run, theme, props, closeOverlay, shared, setShared } from "herdr";

export default class ScratchpadBar extends View {
  key() {
    return props()?.sharedKey || "scratchpad.overlay";
  }

  async close() {
    const ov = props()?.overlay;
    if (ov && shared(this.key()) === ov) {
      setShared(this.key(), null);
    }
  }

  dismiss() {
    const p = props() ?? {};
    if (shared(this.key()) === p.overlay) {
      setShared(this.key(), null);
    }
    if (p.killOnClose && p.terminal) {
      run("terminal.kill", { terminal: p.terminal });
    }
    if (p.overlay) closeOverlay(p.overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const term = terminals().find((x) => x.address === p.terminal);
    const cwd = term?.cwd ? term.cwd.replace(/^\/home\/[^/]+/, "~") : "";
    const title = p.title || "Scratchpad";
    const hint = p.hint || "Ctrl+Space f to toggle";

    return h_flex()
      .size_full()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.surface)
      .border_b(1)
      .border_color(t.accent)
      .text_size(12)
      .child(div().w(7).h(7).rounded(4).bg(t.accent).flex_none())
      .child(div().font_semibold().text_color(t.foreground).child(title))
      .when(Boolean(cwd), (el) =>
        el.child(div().truncate().text_color(t.dim).child(cwd)),
      )
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child(hint))
      .child(
        div()
          .id("scratchpad-close")
          .px(7)
          .py(2)
          .rounded(5)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => this.dismiss())
          .child("✕"),
      );
  }
}
