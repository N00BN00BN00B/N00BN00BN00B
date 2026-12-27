#!/usr/bin/env python3 -I
"""Counts Gemini use per day from a Google Takeout zip (My Activity > Gemini Apps, AI Mode, as JSON).

    python3 -I scripts/gemini.py ~/Downloads/takeout-....zip

Google exports no token counts, so tokens are estimated:
- text and uploaded code or data files at 4 characters per token, images at 1,120 tokens each
- every prompt reads its whole chat again, which is also how the Claude and GPT totals are counted
- the export doesn't say where a chat ends, so a new one starts after GAP minutes of quiet
- a chat never reads more than CONTEXT tokens at once
Thinking, audio, video, made images and uploads missing from the zip are left out.
Only dates and counts are written to data/gemini.json. Prompts, replies and attachments stay in the zip.
"""
import datetime, html.parser, io, json, pathlib, re, sys, zipfile

GAP, CONTEXT, IMAGE = 10, 1_000_000, 1_120
READABLE = re.compile(r"\.(luau?|py|js|ts|json|txt|md|html|css|csv|xml|cs|java|yml|toml)$", re.I)
IMAGES, SKIPPED = {"png", "jpg", "jpeg", "webp", "heic"}, {"mp4", "mov", "wav", "docx"}

SOURCES = {"gemini-app": ("Gemini Apps", "Prompted "), "gemini-ai-mode": ("AI Mode", "Searched for ")}


class Text(html.parser.HTMLParser):
    SKIP = {"style", "script"}

    def __init__(self):
        super().__init__()
        self.size = self.skip = 0

    def handle_starttag(self, tag, attrs):
        self.skip += tag in self.SKIP

    def handle_endtag(self, tag):
        self.skip -= tag in self.SKIP and self.skip > 0

    def handle_data(self, data):
        if not self.skip:
            self.size += len(data)


def visible(markup):
    parser = Text()
    parser.feed(markup)
    parser.close()
    return parser.size


def upload(z, path):
    """Estimated tokens in one uploaded file."""
    kind = path.rsplit(".", 1)[-1].lower() if "." in path.rsplit("/", 1)[-1] else ""
    if kind in IMAGES:
        return IMAGE
    if kind in SKIPPED:
        return 0
    if kind == "zip":
        try:
            with zipfile.ZipFile(io.BytesIO(z.read(path))) as inner:
                return sum(i.file_size for i in inner.infolist() if READABLE.search(i.filename)) // 4
        except zipfile.BadZipFile:
            return 0
    return z.getinfo(path).file_size // 4


out, last = {}, ""
with zipfile.ZipFile(sys.argv[1]) as z:
    for key, (folder, verb) in SOURCES.items():
        name = f"Takeout/My Activity/{folder}/My Activity.json"
        if name not in z.namelist():
            continue
        files = {n.rsplit("/", 1)[-1]: n for n in z.namelist() if n.startswith(f"Takeout/My Activity/{folder}/")}
        days, chat, before = {}, 0, None
        for row in sorted(json.loads(z.read(name)), key=lambda r: r["time"]):
            moment = datetime.datetime.fromisoformat(row["time"].replace("Z", "+00:00"))
            when = moment.astimezone().date().isoformat()
            last = max(last, when)
            if not row["title"].startswith(verb.split()[0]):
                continue
            day = days.setdefault(when, [0, 0])
            if before and (moment - before).total_seconds() > GAP * 60:
                chat = 0
            before = moment
            chat += (len(row["title"].removeprefix(verb)) + sum(visible(item.get("html", "")) for item in row.get("safeHtmlItem", []))) // 4
            for item in row.get("attachedFiles", []):
                file = (item if isinstance(item, str) else item.get("name") or item.get("url", "")).rsplit("/", 1)[-1]
                if file in files:
                    chat += upload(z, files[file])
            chat = min(chat, CONTEXT)
            day[0] += chat
            day[1] += 1
        out[key] = dict(sorted(days.items()))
if not out:
    sys.exit("No Gemini Apps or AI Mode JSON in that zip")
path = pathlib.Path(__file__).resolve().parent.parent / "data/gemini.json"
rows = ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in out.items())
path.write_text(f'{{\n "updated": "{last}",\n "days": {{\n{rows}\n }}\n}}\n')
for k, v in out.items():
    print(k, f"{sum(d[1] for d in v.values()):,} prompts, about {sum(d[0] for d in v.values()):,} tokens, {len(v)} days, from {min(v)}")
