---
name: graphrace-studio-data
description: Creates time-series ranking data (CSV) for GraphRace Studio's bar chart race, line chart race and pie chart race video tools. Use whenever the user wants data for a bar chart race, racing bar chart, line chart race, pie chart race or a "ranking over time" video, or asks for something like "how X changed over the years as a chart/video" — even if they don't say CSV or name the tool. Also triggers on Japanese requests such as バーチャートレース, 線グラフレース, 円グラフレース, ランキング動画, 〇〇の推移.
---

# GraphRace Studio data（2026-12-19.2 版）

Make CSV that loads directly into GraphRace Studio (https://graphrace-studio.com), a free browser tool that turns data into ranking videos. The tool reads columns **by position**, so the column layout must be exact.

## Before making data: check the theme

A race needs **several items competing in every period**. A single series over time (e.g. "Japan's GDP over the years", "the population of Tokyo") is **not** race data — never return a CSV with only one item.

- If the theme names one thing, or is too vague to choose the items (e.g. "economy", "sports"), **do not make data yet**. Ask the user one short question and offer 2–3 concrete race themes, e.g. 「日本のGDPの推移」→「GDP上位国のランキング推移」「日本の都道府県別GDPの推移」のどちらにしますか？
- Also ask when the period, region or measure is unclear and the choice changes the data a lot. Otherwise pick sensible defaults and say what you chose.

## Ask about extra columns

**Always ask this before making the first CSV** — do not skip it, even if the theme is clear. Ask in one short message (together with the theme check above, if any), then wait for the answer:

- **Category column** — groups items for colouring and a legend (e.g. continent, league, company type). Suggest a concrete grouping.
- **Image column** — an icon next to each bar. **If the items are countries/territories, always include flags without asking** (just mention it). Otherwise say whether you can provide usable images or not (see rules below).

Example (Japanese, countries): 「作る前に確認させてください。大陸別のカテゴリ列を付けますか？（国旗の画像は付けておきます）」

Skip the question only if the user already answered it in their request (e.g. "with flags", "no images"). Rules for image URLs:

- Use only images that may be reused in a published video: country flags from `https://flagcdn.com/w320/<code>.png` (public domain), or URLs the user gives you. Do not use logos, photos or images taken from websites, Wikipedia or search results — you cannot confirm the user may use them in a video.
- If no such image exists for the items (companies, people, products…), leave the column empty and tell the user so: e.g. 「企業ロゴなどは使ってよい画像URLを確認できないため、画像列は空欄にしています。使える画像があればURLを入れてください。」

## Pick the tool

| What the user wants | Tool | Tool URL |
|---|---|---|
| Bars that grow and overtake each other (default when unclear) | Bar chart race | `https://graphrace-studio.com/bar-chart-race/app/` |
| Lines that draw over time | Line chart race | `https://graphrace-studio.com/regular-chart/app/` |
| Shares of a whole changing over time | Pie chart race | `https://graphrace-studio.com/pie-chart-race/app/` |

## CSV layout (all three tools)

```
Name,Image URL,2000,2001,2002
Japan,https://flagcdn.com/w320/jp.png,4968,4374,4182
United States,https://flagcdn.com/w320/us.png,10251,10582,10936
```

With a category column, insert it as **column B** (header exactly `Category`, or `カテゴリ` in Japanese) and the image URL moves to column C:

```
Name,Category,Image URL,2000,2001,2002
Japan,Asia,https://flagcdn.com/w320/jp.png,4968,4374,4182
United States,North America,https://flagcdn.com/w320/us.png,10251,10582,10936
```

1. **Column A – name.** Short, common names that read well in a video ("South Korea", not "Republic of Korea"). Write names in the user's language (Japanese user → 日本, アメリカ, 韓国).
2. **Category (optional).** A few groups (about 2–8), short names in the user's language.
3. **Image URL.** Always keep this column, even when empty. See "Ask about extra columns" for which URLs are allowed (`<ISO 3166-1 alpha-2, lowercase>` for flags, e.g. `jp`, `us`, `gb`). Never guess image URLs.
4. **Then one column per period**, oldest → newest, left → right.
   - Header row: years as plain numbers (`2000`, not `2000年`, `FY2000` or `'00`). Dates like `2024-01` are fine for monthly data.
5. **Values: plain numbers only.** No thousands separators, units, `%`, currency symbols or text. State the unit in your reply instead.
6. **Unknown values: leave the cell empty.** No `-`, `N/A`, `null` or `0` as a placeholder.
7. Wrap names containing commas in double quotes.
8. Header labels follow the user's language (`項目名,画像URL,…` for Japanese).

### Tool-specific notes

- **Bar chart race:** about 10–30 items. More items mean more overtaking, which is more fun to watch; the tool can limit how many bars it shows.
- **Line chart race:** about 3–10 items. Too many lines become unreadable.
- **Pie chart race:** about 3–10 items. Each period's values must be parts of the same whole in the same unit. Prefer raw amounts over percentages when you have them.
- Aim for **10+ periods** so the animation has room to move.

## Accuracy — sourced data first

Estimated numbers presented as if they were official data mislead viewers. Follow these rules every time:

1. **Use sourced data first.** Prefer official or well-known sources (national statistics offices, World Bank, IMF, UN, OECD, Our World in Data). If you can browse or run code, fetch real data instead of writing numbers from memory.
2. **No sourced data? Ask before estimating.** If you cannot find sourced data for the theme (or only for part of it), do not make the CSV yet. Ask first, e.g. 「出典のあるデータが見つからないため、推測データになりますが進めてよいですか？」 / "I couldn't find sourced data, so this would be estimated data. Is that OK?" Continue only after the user agrees (or suggest a nearby theme that has sourced data).
3. **Label estimates so nobody can miss them.** If any value is estimated, interpolated or a rough figure:
   - End the `Source:` line with `(includes AI estimates, not official data)` / `（一部AIによる推測値・公式データではありません）`. If everything is estimated, the whole line is `AI estimates (not official data)` / `AIによる推測値（公式データではありません）`. This line is shown in the video, so viewers see it too.
   - After the CSV, add a heading `⚠ Estimated data` / `⚠ 推測データ` and list which items and periods are estimated.
4. If the request is too large to produce reliably by hand (roughly more than 1,500 cells), say so and either narrow the scope with the user or, if you can run code, generate the CSV from a source API.

## Make a link that opens the chart (when you can run code or build URLs)

Instead of asking the user to paste a CSV, you can hand over a **link that opens the finished chart** (data and settings included; nothing is stored on a server; the user exports the video in their own browser). Use it for the bar, line and pie chart races. Use the paste-in flow in "Reply format" only if you cannot make a link.

**If you can run code** (Claude with code execution, ChatGPT code interpreter…): save the CSV to a file and run the script next to this file, then give the user the printed link.

```
python3 scripts/make_link.py data.csv --tool bar-chart-race --lang en \
  --settings '{"titleInput":"GDP of Major Economies","sourceInput":"Source: World Bank","valueSuffix":" bn USD","aspectRatioPreset":"16:9"}'
```
(`node scripts/make_link.mjs …` takes the same options. `--tool` is `bar-chart-race`, `regular-chart` or `pie-chart-race`; add `--lang en` for an English screen. The link is valid for 30 days.)

**Link over 8,000 characters** (the scripts print a warning): chat apps cut long links, so do not paste it as text. Add `--html page.html` to the same command — it writes a one-page file with an **"Open in GraphRace Studio" button** (and the link to copy). Give that file to the user (save it where they can download it, or show it as an HTML file/artifact) and also print the link in your reply as a spare. Reducing items or periods also works. Links stay valid up to 60,000 characters.

Useful `--settings` keys (all optional; anything you leave out gets the default): `titleInput`, `sourceInput`, `valueSuffix` / `valuePrefix`, `decimalPlaces` (0–8), `aspectRatioPreset` (`16:9 9:16 1:1 4:5 3:4 4:3`, default `9:16`), `barColorPalette` (`standard light dark vivid pastel earth ocean sunset forest mono`), `layoutBackgroundColor` (`#rrggbb`), bar chart: `topN` (how many bars), `sortMode` (`desc asc data`); line chart: `lineCount`, `lineCurve` (`straight curved`); pie chart: `pieType` (`pie donut`), `pieMaxItems`. Values must be exactly the allowed ones (a wrong value blanks that setting). **All keys, ranges and the exact format: https://graphrace-studio.com/ai/knowledge/chart-race.md** — read it before using other keys. Do not use paid fonts or BGM unless the user asks.

**If you cannot run code** (also when only this SKILL.md was uploaded and `scripts/` is missing — some apps accept SKILL.md alone, e.g. Gemini): **do not fall back to the paste-in flow yet — write the link by hand** in the light `#t=` form. Rows are joined by `%0A` (not `~`, chat apps turn it into strikethrough), cells by `,`, each cell URL-encoded, plus `&title=…&source=…&unit=…&ratio=16:9&palette=vivid&top=10`. The exact format is in the same document. Always write it when the data is up to about 15 items × 15 periods.

**Write the link as one line inside a code block** (a ``` fence), with nothing else on that line: no line break inside the URL, no "…" shortening, no `[text](URL)`, and not outside the code block (chat apps may mark a long URL as invalid, cut it, or mangle it; the code block also gives the user a copy button). Tell the user to copy it into the address bar.

If you really cannot make the link (more than about 15 × 15, or you cannot build it), say so in one line — "リンクは作りませんでした（理由：…）" / "I did not make a link (reason: …)" — and continue with the paste-in flow below.

Always keep the accuracy rules above, and say with the link: the figures and sources must be checked before publishing (the page itself also shows this notice).

## Reply format

1. Three lines, exactly in this form (the tool reads them and fills its title, source and unit fields). Use the Japanese labels when replying in Japanese:
   ```
   Title: <a short video title, e.g. GDP Ranking of Countries (1980–2023)>
   Source: <source names, short, e.g. IMF World Economic Outlook (Oct 2025); add the estimate label from "Accuracy" if needed>
   Unit: <the unit as it should appear after each number, e.g. billion USD>
   ```
   (日本語: `タイトル: …` / `出典: …` / `単位: …`。単位は数字の後ろに付ける形で、例: `億ドル`、`万人`、`%`)
2. The CSV in **a single code block** (```csv). Nothing else inside the block.
3. The `⚠ Estimated data` section if any value is estimated (see "Accuracy"), and whether images were left empty and why, in a few short lines.
4. How to load it — if you made a link, give it first (code block, one line). Then, as the fallback if the link is shown as invalid or does not open, give the matching tool URL with `?ai=1&ref=skill` (add `&lang=en` when replying in English), e.g.
   `https://graphrace-studio.com/bar-chart-race/app/?ai=1&ref=skill`
   and tell the user: "Open this link, paste my whole reply into box 3, and press Load." (In Japanese: 「このリンクを開き、3番の欄にこの返事を丸ごと貼り付けて「読み込む」を押してください。」)
   If you can save files, you may also offer the CSV as a file; the tool loads CSV/Excel from the Data tab.
5. **Always end with this note** (even when all data is sourced): 「※AIの数値は間違っていることがあります。公開する前に、必ず公式のデータ（出典）で数値を確かめてください。」 / "Note: AI numbers can be wrong. Before publishing, always check the figures against the official data (the sources)."
