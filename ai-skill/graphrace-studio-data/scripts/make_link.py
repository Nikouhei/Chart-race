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
--html FILE: also write a small web page with an "Open in GraphRace Studio" button (and the link to copy).
            Use it when the link is over 8,000 characters: chat apps cut long links, but a file keeps it whole.
Prints the link on stdout. Nothing is sent anywhere.
"""
import argparse, base64, csv, html, io, json, os, re, sys, time, zlib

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


def write_html(path, url, title="", lang="", expire_days=30):
    """A one-page file with an open button, so a long link survives chat apps. Text follows --lang."""
    en = lang == "en"
    esc = lambda x: html.escape(x, quote=True)
    t = title or ("GraphRace Studio chart" if en else "GraphRace Studio のグラフ")
    L = {
        "open": "Open in GraphRace Studio" if en else "GraphRace Studio で開く",
        "lead": "Opens the chart with the data and settings already filled in. Export the video in your browser." if en
                else "データと設定が入った状態でグラフが開きます。動画の書き出しは、開いたブラウザで行います。",
        "copy": "Copy link" if en else "リンクをコピー",
        "done": "Copied" if en else "コピーしました",
        "exp": ("This link is valid for %d days." % expire_days) if en else ("このリンクは作成から%d日間有効です。" % expire_days),
        "chk": "AI-made numbers can be wrong. Check the figures against the sources before you publish." if en
               else "AIの数値は間違っていることがあります。公開する前に、必ず出典で数値を確かめてください。",
    }
    page = (
        '<!DOCTYPE html><html lang="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        "<title>%s</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;color:#222;line-height:1.6}"
        "h1{font-size:1.3rem}a.b{display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:10px;margin:12px 0}"
        "textarea{width:100%%;height:5em;font-size:12px;word-break:break-all}button{padding:8px 14px;margin-top:6px}.n{font-size:.9rem;color:#555}</style></head><body>"
        '<h1>%s</h1><p>%s</p><p><a class="b" href="%s" target="_blank" rel="noopener">%s</a></p>'
        '<textarea id="u" readonly>%s</textarea><br><button id="c" type="button">%s</button>'
        '<p class="n">%s%s<br>%s</p>'
        "<script>document.getElementById('c').onclick=function(){var u=document.getElementById('u');u.select();"
        "(navigator.clipboard?navigator.clipboard.writeText(u.value):Promise.reject()).catch(function(){document.execCommand('copy')});this.textContent='%s'}</script>"
        "</body></html>"
    ) % ("en" if en else "ja", esc(t), esc(t), L["lead"], esc(url), L["open"], esc(url), L["copy"],
         L["exp"] if expire_days else "", "", L["chk"], L["done"])
    with open(path, "w", encoding="utf-8") as f:
        f.write(page)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv_file")
    ap.add_argument("--tool", default="bar-chart-race")
    ap.add_argument("--name", default="")
    ap.add_argument("--settings", default="")
    ap.add_argument("--lang", default="")
    ap.add_argument("--expire-days", type=int, default=30)
    ap.add_argument("--base", default="https://graphrace-studio.com")
    ap.add_argument("--html", default="")
    a = ap.parse_args()
    settings = {}
    if a.settings:
        text = open(a.settings, encoding="utf-8").read() if os.path.exists(a.settings) else a.settings
        settings = json.loads(text)
    with open(a.csv_file, encoding="utf-8") as f:
        url = make_link(f.read(), a.tool, a.name, settings, a.base, a.lang, a.expire_days)
    if len(url) > 8000 and not a.html:
        sys.stderr.write("warning: link is %d characters; some chat apps cut links over about 8000. Add --html page.html to hand over a page with an open button, or use fewer items/periods.\n" % len(url))
    if len(url) > 60000:
        raise SystemExit("link is too long (over 60000 characters); the tool will not open it. Reduce the data.")
    if a.html:
        write_html(a.html, url, settings.get("titleInput", "") or a.name, a.lang, a.expire_days)
        sys.stderr.write("wrote %s (give this file to the user; the link is also printed below)\n" % a.html)
    print(url)


if __name__ == "__main__":
    main()
