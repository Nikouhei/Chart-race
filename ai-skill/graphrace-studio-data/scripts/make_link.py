#!/usr/bin/env python3
"""GraphRace Studio の共有リンクを作る。CSV（＋設定の JSON）→ 開くと同じグラフが再現されるリンク。
Make a GraphRace Studio share link from a CSV (and optional settings JSON). Standard library only.

  python3 make_link.py data.csv --tool bar-chart-race --name "GDP ranking" \
      --settings '{"titleInput":"GDP (USD trillions)","sourceInput":"Source: World Bank","aspectRatioPreset":"16:9"}'

CSV: row 1 = header. Columns: name, [Category,] Image URL, period1, period2, ... (oldest -> newest)
--tool: bar-chart-race | regular-chart | pie-chart-race (bar | line | pie also work)
--settings: JSON text or a path to a JSON file. Keys are the setting names in the AI guide
            (titleInput, sourceInput, valueSuffix, aspectRatioPreset, barColorPalette ...).
            telops / customBarColors / customCategoryColors may sit in the same object.
--lang en: open the tool screen in English.  --expire-days N: link validity (default 30, 0 = no expiry).
--base: site address (default https://graphrace-studio.com; use http://localhost:PORT to test locally).
Prints the link on stdout. Nothing is sent anywhere.
"""
import argparse, base64, csv, io, json, os, re, sys, time, zlib

TOOLS = {"bar": "bar-chart-race", "line": "regular-chart", "pie": "pie-chart-race"}
LIFTED = ("telops", "customBarColors", "customCategoryColors")


def column_name(i):
    name = ""
    n = i + 1
    while n > 0:
        n, r = divmod(n - 1, 26)
        name = chr(65 + r) + name
    return name


def detect_roles(head):
    """Header row -> (has_category, has_image). A period header starts with a digit."""
    is_period = lambda h: bool(re.match(r"^\s*[0-9０-９]", h or ""))
    lead = 0
    while lead < 2 and lead + 1 < len(head) and head[lead + 1].strip() and not is_period(head[lead + 1]):
        lead += 1
    if lead == 2:
        return True, True
    if lead == 1:
        return (True, False) if re.match(r"^(カテゴリ|カテゴリー|category)$", head[1].strip(), re.I) else (False, True)
    return False, len(head) > 1 and not head[1].strip()


def make_link(csv_text, tool, name="", settings=None, base="https://graphrace-studio.com", lang="", expire_days=30):
    tool = TOOLS.get(tool, tool)
    if tool not in TOOLS.values():
        raise SystemExit("tool must be bar-chart-race, regular-chart or pie-chart-race")
    table = [[c.strip() for c in row] for row in csv.reader(io.StringIO(csv_text.lstrip("﻿"))) if any(c.strip() for c in row)]
    if len(table) < 2 or len(table[0]) < 3:
        raise SystemExit("CSV needs a header row, at least 1 data row and 3 columns")
    width = max(len(r) for r in table)
    columns = [column_name(i) for i in range(width)]
    rows = [{col: (r[i] if i < len(r) else "") for i, col in enumerate(columns)} for r in table]
    cat, img = detect_roles(table[0])
    merged = {"useCategoryColumn": cat, "useImageColumn": img}
    if cat:
        merged.update({"barColorMode": "category", "showCategoryLegend": True})
    extra = {}
    for key, value in (settings or {}).items():
        (extra if key in LIFTED else merged)[key] = value
    obj = {"version": 1, "tool": tool, "src": "ai", "name": name or merged.get("titleInput", ""),
           "data": {"columns": columns, "rows": rows}, "settings": merged}
    if expire_days:
        obj["exp"] = int(time.time()) + int(expire_days) * 86400
    obj.update(extra)
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    token = base64.urlsafe_b64encode(zlib.compress(raw, 9)).rstrip(b"=").decode("ascii")
    return "%s/%s/app/%s#p=1.%s" % (base.rstrip("/"), tool, "?lang=en" if lang == "en" else "", token)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv_file")
    ap.add_argument("--tool", default="bar-chart-race")
    ap.add_argument("--name", default="")
    ap.add_argument("--settings", default="")
    ap.add_argument("--lang", default="")
    ap.add_argument("--expire-days", type=int, default=30)
    ap.add_argument("--base", default="https://graphrace-studio.com")
    a = ap.parse_args()
    settings = {}
    if a.settings:
        text = open(a.settings, encoding="utf-8").read() if os.path.exists(a.settings) else a.settings
        settings = json.loads(text)
    with open(a.csv_file, encoding="utf-8") as f:
        url = make_link(f.read(), a.tool, a.name, settings, a.base, a.lang, a.expire_days)
    if len(url) > 8000:
        sys.stderr.write("warning: link is %d characters; some chat apps cut links over about 8000. Use fewer items/periods.\n" % len(url))
    if len(url) > 60000:
        raise SystemExit("link is too long (over 60000 characters); the tool will not open it. Reduce the data.")
    print(url)


if __name__ == "__main__":
    main()
