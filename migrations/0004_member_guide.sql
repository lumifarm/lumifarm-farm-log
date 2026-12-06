-- 第一次登入時要看完填寫說明並按確認，之後才能新增或修改資料。
ALTER TABLE members ADD COLUMN guide_ack_at TEXT;
