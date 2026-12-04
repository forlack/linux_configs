#!/usr/bin/env python3
"""Fetch remaining quota (%) for Claude Code, Codex, and Antigravity (agy) as JSON."""
import concurrent.futures
import json
import subprocess
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HOME = Path.home()


def fmt_reset_epoch(ts):
    if not ts or ts <= 86400:
        return ""
    diff = int(ts - time.time())
    if diff <= 0:
        return "soon"
    days, rem = divmod(diff, 86400)
    hours, rem = divmod(rem, 3600)
    mins = rem // 60
    if days > 0:
        return f"resets in {days}d {hours}h"
    if hours > 0:
        return f"resets in {hours}h {mins}m"
    return f"resets in {mins}m"


def fmt_reset_iso(s):
    if not s:
        return ""
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.year <= 1971:
            return ""
        return fmt_reset_epoch(dt.timestamp())
    except Exception:
        return ""


def fetch_claude():
    out = {"key": "claude", "name": "Claude Code", "icon": "icons/claude.svg", "bars": [], "error": None}
    try:
        creds_path = HOME / ".claude" / ".credentials.json"
        if not creds_path.is_file():
            out["error"] = "Not logged in"
            return out
        creds = json.loads(creds_path.read_text())
        tok = creds.get("claudeAiOauth", {}).get("accessToken")
        if not tok:
            out["error"] = "No OAuth token"
            return out
        req = urllib.request.Request(
            "https://api.anthropic.com/api/oauth/usage",
            headers={
                "Authorization": f"Bearer {tok}",
                "anthropic-beta": "oauth-2025-04-20",
                "User-Agent": "claude-code/2.1.0",
            },
        )
        with urllib.request.urlopen(req, timeout=8) as r:
            data = json.loads(r.read().decode())
        for field, label in (("five_hour", "5-hour"), ("seven_day", "Weekly")):
            w = data.get(field)
            if isinstance(w, dict) and w.get("utilization") is not None:
                used = float(w["utilization"])
                left = max(0, min(100, round(100.0 - used)))
                out["bars"].append({
                    "label": label,
                    "left": left,
                    "reset": fmt_reset_iso(w.get("resets_at")),
                })
    except Exception as e:
        out["error"] = str(e)
    return out


def window_label(mins):
    if not mins:
        return "Quota"
    if mins <= 360:
        return f"{mins // 60}-hour"
    if mins >= 1440:
        d = round(mins / 1440)
        return "Weekly" if d == 7 else f"{d}-day"
    return f"{mins}m"


def fetch_codex():
    out = {"key": "codex", "name": "Codex", "icon": "icons/codex.svg", "bars": [], "error": None}
    try:
        codex_dir = HOME / ".codex" / "sessions"
        files = sorted(
            codex_dir.glob("*/*/*/rollout-*.jsonl"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        rl = None
        for f in files[:10]:
            for line in reversed(f.read_text(errors="ignore").splitlines()):
                if '"rate_limits"' not in line:
                    continue
                try:
                    d = json.loads(line)
                except Exception:
                    continue
                cand = d.get("payload", {}).get("rate_limits")
                if isinstance(cand, dict) and (cand.get("primary") or cand.get("secondary")):
                    rl = cand
                    break
            if rl:
                break
        if not rl:
            out["error"] = "No recent rate limit data"
            return out
        for slot in ("secondary", "primary"):
            w = rl.get(slot)
            if isinstance(w, dict) and w.get("used_percent") is not None:
                used = float(w["used_percent"])
                left = max(0, min(100, round(100.0 - used)))
                out["bars"].append({
                    "label": window_label(w.get("window_minutes")),
                    "left": left,
                    "reset": fmt_reset_epoch(w.get("resets_at")),
                })
    except Exception as e:
        out["error"] = str(e)
    return out


def fetch_agy():
    out = {"key": "antigravity", "name": "Antigravity (agy)", "icon": "icons/antigravity.svg", "bars": [], "error": None}
    try:
        res = subprocess.run(["agy", "usage"], capture_output=True, text=True, timeout=10)
        if res.returncode != 0:
            out["error"] = (res.stderr or res.stdout or "agy usage failed").strip()
            return out
        for line in res.stdout.splitlines():
            parts = line.split("\t")
            if len(parts) < 3:
                continue
            group, limit_name, pct_str = parts[0].strip(), parts[1].strip(), parts[2].strip()
            reset_iso = parts[3].strip() if len(parts) > 3 else ""
            try:
                left = max(0, min(100, int(pct_str.rstrip("%"))))
            except ValueError:
                continue
            short_group = "Gemini" if "Gemini" in group else "Claude/GPT" if "Claude" in group else group
            short_win = "5h" if "Five Hour" in limit_name else "Weekly" if "Weekly" in limit_name else limit_name
            out["bars"].append({
                "label": f"{short_group} · {short_win}",
                "left": left,
                "reset": fmt_reset_iso(reset_iso),
            })
    except Exception as e:
        out["error"] = str(e)
    return out


def main():
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        f_claude = pool.submit(fetch_claude)
        f_codex = pool.submit(fetch_codex)
        f_agy = pool.submit(fetch_agy)
        agents = [f_claude.result(), f_codex.result(), f_agy.result()]
    print(json.dumps({"updated_at": int(time.time()), "agents": agents}))


if __name__ == "__main__":
    main()
