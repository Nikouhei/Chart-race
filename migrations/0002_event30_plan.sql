-- イベントパス（plan = 'event30'）を licenses に入れられるようにする。
-- SQLite は CHECK 制約を ALTER で変えられないので、テーブルを作り直して中身を写す。
-- 適用: npx wrangler d1 migrations apply grs-licenses --remote
-- （preview も本番設定も同じ D1 なので、1回の適用で両方に効く。適用前に event30 の購入が入ると webhook が失敗する）

PRAGMA foreign_keys = OFF;

CREATE TABLE licenses_new (
  key             TEXT PRIMARY KEY,                 -- 例: GRS-ABCD-EFGH-JKLM
  email           TEXT NOT NULL,
  plan            TEXT NOT NULL CHECK (plan IN ('pass7', 'event30', 'monthly', 'yearly')),
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'past_due', 'canceled', 'refunded')),
  expires_at      INTEGER NOT NULL,                 -- この時刻を過ぎたら無効
  subscription_id TEXT,                             -- 1回払い（7日パス・イベントパス）は NULL
  customer_id     TEXT,
  session_id      TEXT NOT NULL UNIQUE,             -- Checkout Session。二重発行の防止にも使う
  payment_intent  TEXT,                             -- charge.refunded から引くため
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

INSERT INTO licenses_new
  (key, email, plan, status, expires_at, subscription_id, customer_id, session_id, payment_intent, created_at, updated_at)
SELECT
  key, email, plan, status, expires_at, subscription_id, customer_id, session_id, payment_intent, created_at, updated_at
FROM licenses;

DROP TABLE licenses;
ALTER TABLE licenses_new RENAME TO licenses;

CREATE INDEX IF NOT EXISTS idx_licenses_subscription ON licenses (subscription_id);
CREATE INDEX IF NOT EXISTS idx_licenses_payment_intent ON licenses (payment_intent);
CREATE INDEX IF NOT EXISTS idx_licenses_email ON licenses (email);

PRAGMA foreign_keys = ON;
