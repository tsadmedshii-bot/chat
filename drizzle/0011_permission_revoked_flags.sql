-- Чат эцсийн хувилбар: хураасан эрхийн тэмдэг.
-- Гэрээний хоёр дахь check (хоёр тал зөвшөөрөх) ороход canBan/canStyle
-- автоматаар true болдог. Хэрвээ хоёр check-ийн ДУНДУУР том админ
-- эрхийг хураасан бол тэр хураалт нь хоёр дахь check-д чимээгүй
-- хүчингүй болж, эрх сэргэдэг байсан. Энэ хоёр багана нь хураалтыг
-- санах ба auto-grant нь хураагдсан эрхийг алгасна. Эрхийг дахин
-- олгоход тэмдэг арилна; албан тушаал бууруулахад мөн арилна.
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_ban_revoked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_style_revoked BOOLEAN NOT NULL DEFAULT FALSE;
