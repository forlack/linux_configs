// Tmux-style prefix leader overlay (bound to Ctrl+Space in keys.json).
// Grabs the next keypress, runs the matching Herdr command, and closes.

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  run,
  hc,
  home,
  focused,
  terminals,
  theme,
  props,
  openOverlay,
  closeOverlay,
  shared,
  setShared,
  notify,
  checking,
} from "herdr";

const BARE_MODIFIERS = new Set(["shift", "control", "alt", "platform", "function", "meta", "super"]);

export default class TmuxLeader extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (!checking()) cx.timer.after(30, () => this.handle.focus());
  }

  dismiss() {
    const ov = props()?.overlay;
    if (ov) closeOverlay(ov);
  }

  dispatch(cmd, args) {
    this.dismiss();
    run(cmd, args);
  }

  toggleScratchpad(cx) {
    const openId = shared("scratchpad.overlay");
    if (typeof openId === "string" && openId.length > 0) {
      setShared("scratchpad.overlay", null);
      closeOverlay(openId);
      this.dismiss();
      return;
    }

    cx.spawn(async () => {
      try {
        const savedAddr = shared("scratchpad.terminal");
        const live = terminals();
        let addr =
          typeof savedAddr === "string" && live.some((t) => t.address === savedAddr && !t.exited)
            ? savedAddr
            : live.find((t) => t.name === "scratchpad" && !t.exited)?.address ?? null;

        if (!addr) {
          const res = await hc([
            "run",
            "--bg",
            "--json",
            "--no-parent",
            "--name",
            "scratchpad",
            "--cwd",
            home(),
          ]);
          if (res.code !== 0) {
            this.dismiss();
            notify({ title: "Scratchpad failed", body: res.stderr || res.stdout, level: "error" });
            return;
          }
          const parsed = JSON.parse(res.stdout);
          addr = parsed.address || parsed.id || parsed.name;
          if (!addr) {
            this.dismiss();
            notify({ title: "Scratchpad failed", body: "No terminal address returned", level: "error" });
            return;
          }
          setShared("scratchpad.terminal", addr);
        }

        this.dismiss();
        const winId = openOverlay({
          kind: "dialog",
          width: 0.85,
          height: 0.85,
          layout: {
            type: "column",
            children: [
              {
                type: "block",
                size: { px: 30 },
                content: { mod: "scratchpad-bar", props: { terminal: addr } },
              },
              {
                type: "block",
                content: { terminal: addr },
              },
            ],
          },
        });
        setShared("scratchpad.overlay", winId);
      } catch (err) {
        this.dismiss();
        notify({ title: "Scratchpad error", body: String(err), level: "error" });
      }
    });
  }

  toggleToolPopup(cx, { key, title, hint, argv, width, height, useCwd }) {
    const ovKey = `popup.${key}.overlay`;
    const termKey = `popup.${key}.terminal`;
    const openId = shared(ovKey);
    if (typeof openId === "string" && openId.length > 0) {
      const prevAddr = shared(termKey);
      setShared(ovKey, null);
      setShared(termKey, null);
      closeOverlay(openId);
      if (typeof prevAddr === "string" && prevAddr.length > 0) {
        run("terminal.kill", { terminal: prevAddr });
      }
      this.dismiss();
      return;
    }

    const cwd = (useCwd && focused()?.cwd) || home();
    cx.spawn(async () => {
      try {
        const res = await hc([
          "run",
          "--bg",
          "--json",
          "--no-parent",
          "--rm",
          "--cwd",
          cwd,
          "--",
          ...argv,
        ]);
        if (res.code !== 0) {
          this.dismiss();
          notify({ title: `${title} failed`, body: res.stderr || res.stdout, level: "error" });
          return;
        }
        const parsed = JSON.parse(res.stdout);
        const addr = parsed.address || parsed.id || parsed.name;
        if (!addr) {
          this.dismiss();
          notify({ title: `${title} failed`, body: "No terminal address returned", level: "error" });
          return;
        }

        this.dismiss();
        const winId = openOverlay({
          kind: "dialog",
          width,
          height,
          layout: {
            type: "column",
            children: [
              {
                type: "block",
                size: { px: 30 },
                content: {
                  mod: "scratchpad-bar",
                  props: {
                    terminal: addr,
                    title,
                    hint,
                    sharedKey: ovKey,
                    killOnClose: true,
                  },
                },
              },
              {
                type: "block",
                content: { terminal: addr },
              },
            ],
          },
        });
        setShared(ovKey, winId);
        setShared(termKey, addr);
      } catch (err) {
        this.dismiss();
        notify({ title: `${title} error`, body: String(err), level: "error" });
      }
    });
  }

  handleKey(e, cx) {
    const k = e.key;
    const ch = e.key_char ?? "";
    const mod = e.modifiers ?? {};

    if (BARE_MODIFIERS.has(k)) return;
    cx.stop_propagation();

    if (k === "escape") {
      this.dismiss();
      return;
    }

    // Ctrl+Space twice -> pass Ctrl+Space through to the focused terminal.
    if ((k === "space" || ch === " ") && mod.control) {
      this.dispatch("terminal.send_key", { keys: "ctrl-space" });
      return;
    }

    // Arrows -> resize pane
    if (k === "left" || k === "right" || k === "up" || k === "down") {
      this.dispatch("pane.resize", { direction: k });
      return;
    }

    // Digits 1-9 (unshifted) -> tab.select
    if (!mod.control && !mod.alt && ch >= "1" && ch <= "9") {
      this.dispatch("tab.select", { index: Number(ch) });
      return;
    }

    // Character / key chords
    const token = ch || k;
    switch (token) {
      case "c":
        this.dispatch("tab.new");
        return;
      case "\\":
        this.dispatch("pane.split", { direction: "right" });
        return;
      case "-":
        this.dispatch("pane.split", { direction: "down" });
        return;
      case "x":
        this.dispatch("pane.close");
        return;
      case "z":
        this.dispatch("pane.zoom");
        return;
      case ",":
        this.dispatch("tab.rename");
        return;
      case "&":
        this.dispatch("tab.close");
        return;
      case "n":
        this.dispatch("tab.next");
        return;
      case "p":
        this.dispatch("tab.prev");
        return;
      case "h":
        this.dispatch("pane.go", { direction: "left" });
        return;
      case "j":
        this.dispatch("pane.go", { direction: "down" });
        return;
      case "k":
        this.dispatch("pane.go", { direction: "up" });
        return;
      case "l":
        this.dispatch("pane.go", { direction: "right" });
        return;
      case "{":
        this.dispatch("pane.swap", { direction: "left" });
        return;
      case "}":
        this.dispatch("pane.swap", { direction: "right" });
        return;
      case "w":
      case "s":
        this.dispatch("mod.open", { name: "cosmic-picker" });
        return;
      case ":":
        this.dispatch("app.palette");
        return;
      case "?":
        this.dismiss();
        openOverlay({ mod: "tmux-help", kind: "dialog", width: 540, height: 264 });
        return;
      case "f":
        this.toggleScratchpad(cx);
        return;
      case "b":
        this.toggleToolPopup(cx, {
          key: "btop",
          title: "btop",
          hint: "q or Ctrl+Space b to close",
          argv: ["btop"],
          width: 0.82,
          height: 0.82,
          useCwd: false,
        });
        return;
      case "e":
        this.toggleToolPopup(cx, {
          key: "yazi",
          title: "yazi",
          hint: "q or Ctrl+Space e to close",
          argv: ["yazi"],
          width: 0.9,
          height: 0.9,
          useCwd: true,
        });
        return;
      case "/":
        this.dispatch("mod.open", { name: "session-picker" });
        return;
      default:
        this.dismiss();
    }
  }

  render() {
    const t = theme();
    return h_flex()
      .id("tmux-leader")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.handleKey(e, cx))
      .size_full()
      .px(10)
      .gap(6)
      .items_center()
      .justify_center()
      .bg(t.popover)
      .text_size(11)
      .child(div().w(6).h(6).rounded(3).bg(t.accent).flex_none())
      .child(div().font_semibold().text_color(t.foreground).child("PREFIX"))
      .child(div().text_color(t.dim).child("?"));
  }
}
