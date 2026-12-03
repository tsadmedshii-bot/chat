-- Шинэчлэлт 22: нас, хүйс — зөвхөн профайл дээр.
-- Нас (1–120) болон хүйс ('male' | 'female') нь хэрэглэгчийн профайл
-- дээр л харагдана: ганц хэрэглэгчийн хариулт (/api/me, /api/users/:id,
-- бүртгэлийн хариулт) -д дамждаг; жагсаалт (гишүүд, DM, өрөөний мессеж,
-- пост, сэтгэгдэл) болон нэрний хажууд хэзээ ч гарахгүй.
-- Хоёр талбар хоёул NULL байж болно — хуучин хэрэглэгчдэд хоосон
-- эхэлж, тэд өөрсдөө профайл дээрээ бөглөнө.
ALTER TABLE users ADD COLUMN IF NOT EXISTS age INTEGER NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS gender TEXT NULL;
ALTER TABLE users ADD CONSTRAINT users_age_range CHECK (age IS NULL OR (age BETWEEN 1 AND 120));
ALTER TABLE users ADD CONSTRAINT users_gender_values CHECK (gender IS NULL OR gender IN ('male', 'female'));
