-- Чат эцсийн хувилбар: цорын ганц том админы баталгаа.
-- Анхны бүртгэлийн check-then-insert race-ээс хоёр админ үүсэхээс
-- сэргийлж, өгөгдлийн сангийн түвшинд хэсэгчилсэн unique index нэмнэ.
-- Одоо байгаа амьд өгөгдөлд админ нэг л байгаа тул index шууд үүснэ.
CREATE UNIQUE INDEX IF NOT EXISTS users_single_admin_idx ON users ((1)) WHERE role = 'admin';
