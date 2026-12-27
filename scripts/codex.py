#!/usr/bin/env python3
"""Writes slim copies of every Codex session to a folder so CodeBurn can count them.

    python3 scripts/codex.py <folder>

Codex compresses older sessions to .jsonl.zst, which CodeBurn skips. Claude chats that Codex imported are left out,
because CodeBurn already counts them under Claude. collect.mjs deletes the folder when it is done.
"""
import json, multiprocessing, pathlib, re, sys
from compression import zstd
home, out = pathlib.Path.home() / ".codex", pathlib.Path(sys.argv[1])
KEEP = re.compile(rb'"(token_count|turn_context|session_meta|function_call|local_shell_call|custom_tool_call|web_search_call)"')
def imported():
    text = "".join(p.read_text() for p in (home / "external_agent_session_imports.json", home / "claude-cowork-import-history.json") if p.exists())
    return set(re.findall(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", text))
def slim(path):
    to = out / path.relative_to(home).as_posix().removesuffix(".zst")
    to.parent.mkdir(parents=True, exist_ok=True)
    with (zstd.open(path, "rb") if path.suffix == ".zst" else open(path, "rb")) as src, open(to, "wb") as dst:
        for line in src:
            if KEEP.search(line[:300]): dst.write(line)
if __name__ == "__main__":
    skip = imported()
    files = [p for d in ("sessions", "archived_sessions") for p in (home / d).rglob("*.jsonl*") if not any(i in skip for i in re.findall(r"[0-9a-f]{8}-[0-9a-f-]{27}", p.name))]
    with multiprocessing.get_context("fork").Pool(4) as pool: pool.map(slim, files, chunksize=4)
    print(len(files), "sessions")
