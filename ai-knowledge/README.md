# ai-knowledge — AI 向け操作資料の元ファイル

配信しない（`.assetsignore`・`build/legacy-files.mjs` で除外）。`build/ai-knowledge.mjs` が `dist/ai/knowledge/` に書き出す。
設計は `docs/ai-guide-design.md`。

## 書き方
- `ja/*.md` に1ファイル。先頭に front matter（`id` `title` `bundles` `version` `draft` `watch`）
- `bundles: [all]` は全ツールの資料に入る共通編。ツールごとの名前は `bundles.json` に足す
- 画面の文言は `[[…]]` で書く（出力では「…」）。`watch` に書いたソースにその文言が無いとビルドが止まる
- 1機能 = 1節（`###`）。場所／できること／手順／設定と意味／使えるプラン／できないこと／よくある勘違い
- 書くのは**確認した事実だけ**。価格・内部の課金判定・secret は書かない
- 未公開の機能は `draft: true`（本番ビルドには出ない）
- サイトの URL は `{{SITE}}` と書く（確認用プレビューでは自分の URL に置き換わる）
- 直したら `version` を今日の日付にする
- 1ファイルの結合後は 15,000 字で警告、20,000 字でエラー
