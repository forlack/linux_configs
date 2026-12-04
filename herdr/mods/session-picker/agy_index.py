#!/usr/bin/env python3
"""Read top-level Antigravity (agy) conversations from conversation_summaries.db as JSON."""
import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse

HOME = Path.home()
DB = HOME / ".gemini" / "antigravity-cli" / "conversation_summaries.db"
BRAIN = HOME / ".gemini" / "antigravity-cli" / "brain"


def parse_ts(s: str) -> float:
    if not s:
        return 0.0
    # Strip sub-microsecond nanoseconds (e.g. .031238164+00:00 -> .031238+00:00)
    s = s.strip().replace(" ", "T")
    if "." in s:
        head, rest = s.split(".", 1)
        for sep in ("+", "-", "Z"):
            if sep in rest:
                frac, tz = rest.split(sep, 1)
                s = f"{head}.{frac[:6]}{sep}{tz}"
                break
        else:
            s = f"{head}.{rest[:6]}"
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(s).timestamp()
    except Exception:
        return 0.0


def parse_cwd(uris_json: str) -> str:
    try:
        uris = json.loads(uris_json or "[]")
        for u in uris:
            if isinstance(u, str) and u.startswith("file://"):
                p = unquote(urlparse(u).path)
                if p:
                    return p.rstrip("/") or "/"
    except Exception:
        pass
    return str(HOME)


def main():
    if not DB.is_file():
        print("[]")
        return

    rows = []
    try:
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=2.0)
        cur = con.cursor()
        q = """
            SELECT conversation_id, title, preview, last_modified_time, workspace_uris
            FROM conversation_summaries
            WHERE nesting_depth = 0
              AND (parent_conversation_id IS NULL OR parent_conversation_id = '')
              AND step_count > 0
            ORDER BY last_modified_time DESC
            LIMIT 300
        """
        for cid, title, preview, mtime_str, uris in cur.execute(q):
            epoch = parse_ts(mtime_str)
            short_date = datetime.fromtimestamp(epoch).strftime("%m-%d %H:%M") if epoch else ""
            label = (title or "").strip() or (preview or "").strip().splitlines()[0][:80] or "(untitled)"
            cwd = parse_cwd(uris)
            transcript = BRAIN / cid / ".system_generated" / "logs" / "transcript.jsonl"
            rows.append({
                "epoch": int(epoch),
                "date": short_date,
                "tool": "agy",
                "title": label,
                "cwd": cwd,
                "uuid": cid,
                "path": str(transcript),
            })
        con.close()
    except Exception:
        pass

    print(json.dumps(rows))


if __name__ == "__main__":
    main()
