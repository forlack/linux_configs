#!/usr/bin/env python3
"""Return the recent turns of a Claude, Codex, or Antigravity (agy) session as JSON."""
import importlib.util
import json
import os
import re
import sys
from pathlib import Path

PREVIEW_SRC = Path.home() / "linux_configs" / "tmux" / "sesh-picker" / "preview.py"
USER_REQ_RE = re.compile(r"<USER_REQUEST>\s*(.*?)\s*</USER_REQUEST>", re.DOTALL)


def load_preview_module():
    spec = importlib.util.spec_from_file_location("sesh_preview", PREVIEW_SRC)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def collect_agy(lines):
    turns = []
    for line in lines:
        try:
            d = json.loads(line)
        except Exception:
            continue
        t = d.get("type")
        if t == "USER_INPUT":
            raw = d.get("content") or ""
            m = USER_REQ_RE.search(raw)
            text = (m.group(1) if m else raw).strip()
            if text:
                turns.append(("user", text))
        elif t == "PLANNER_RESPONSE":
            text = (d.get("content") or "").strip()
            if text:
                turns.append(("assistant", text))
    return turns


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"turns": []}))
        return
    tool, path = sys.argv[1], sys.argv[2]
    if not os.path.isfile(path):
        print(json.dumps({"turns": [], "error": "Session transcript not found"}))
        return

    mod = load_preview_module()
    lines = mod.tail_lines(path)
    if tool == "claude":
        turns = mod.collect_claude(lines)
    elif tool == "codex":
        turns = mod.collect_codex(lines)
    elif tool == "agy":
        turns = collect_agy(lines)
    else:
        turns = []

    recent = turns[-16:]
    out = []
    for role, text in reversed(recent):
        text = text.strip()
        if len(text) > 1600:
            text = text[:1600] + "…"
        out.append({"role": role, "text": text})
    print(json.dumps({"turns": out}))


if __name__ == "__main__":
    main()
