// Чат — тогтмол цэвэрлэгээний ажил (in-process, 60 секунд тутамд).
// Сервер нь Railway дээр ганц instance-аар ажилладаг тул setInterval хангалттай.
// 1) 15 минутаас хуучин өрөөний мессежийг устгана
//    (постод хамаарахгүй — постууд хэвээрээ үлдэнэ). Угтах мессеж нь
//    1 цаг (60 минут) харагдана — шинэ гишүүнийг бүгд харж амжихын тулд.
//    ХУВЬ ЧАТ (DM) УСТАХГҮЙ — хэрэглэгчийн шийдвэр (2026-12-02): хувь
//    чатын бичвэр нь хэрэглэгч өөрөө устгах товчоор устгах хүртэл
//    үүрд үлдэнэ. Тиймээс direct_messages дээр DELETE хийхгүй.
// 2) Хугацаа нь дууссан хугацаатай банг тайлж, бангийн түүхийг
//    auto_expired гэж тэмдэглэнэ (байнга банд хүрэхгүй).
// Юу ч устгаж/тайлаагүй үед лог бичихгүй — лог спам үүсгэхгүйн тулд.

import { sql } from 'drizzle-orm';
import { db } from './db';

const MESSAGE_TTL = "interval '15 minutes'";
/** Угтах мессеж нь энгийн мессежээс удаан — 1 цаг харагдана. */
const WELCOME_TTL = "interval '60 minutes'";
const DEFAULT_INTERVAL_MS = 60_000;

export interface CleanupResult {
  deletedMessages: number;
  deletedWelcome: number;
  expiredBans: number;
}

export async function runCleanup(): Promise<CleanupResult> {
  const msg = await db.execute(sql.raw(`DELETE FROM messages WHERE kind <> 'welcome' AND created_at < now() - ${MESSAGE_TTL}`));
  const welcome = await db.execute(sql.raw(`DELETE FROM messages WHERE kind = 'welcome' AND created_at < now() - ${WELCOME_TTL}`));
  // Хувь чат (direct_messages) ЭНД УСТАХГҮЙ — хэрэглэгч өөрөө устгах
  // хүртэл үүрд үлдэнэ (2026-12-02 шийдвэр). Гэхдээ устгасан DM дээр
  // үлдсэн өнчин урвалыг доорх 'dm' цэвэрлэгээ арилгадаг хэвээрээ.
  // Устсан мессеж/сэтгэгдэл дээр үлдсэн өнчин урвалуудыг арилгана.
  await db.execute(
    sql.raw(`DELETE FROM reactions WHERE target_type = 'message' AND target_id NOT IN (SELECT id FROM messages)`),
  );
  await db.execute(
    sql.raw(`DELETE FROM reactions WHERE target_type = 'dm' AND target_id NOT IN (SELECT id FROM direct_messages)`),
  );
  await db.execute(
    sql.raw(`DELETE FROM reactions WHERE target_type = 'comment' AND target_id NOT IN (SELECT id FROM post_comments)`),
  );
  // Typing төлөв нь 5 секундын дараа хугацаа нь дуусна гэж уншигддаг —
  // 60 секундээс хуучин мөрийг арилгана (ping нь 2 секунд тутамд ирдэг).
  await db.execute(
    sql.raw(`DELETE FROM typing_states WHERE updated_at < now() - interval '60 seconds'`),
  );
  // Хугацаа нь дууссан банг олж, нэг мэдэгдэлд (CTE) тайлж түүхийг тэмдэглэнэ.
  // JS массивыг ANY($1) руу дамжуулах нь pg драйверт "malformed array literal"
  // алдаа өгдөг нь батлагдсан тул массив параметр ашиглахгүй.
  const expired = await db.execute(
    sql.raw('SELECT id FROM users WHERE banned_until IS NOT NULL AND banned_until < now()'),
  );
  const expiredCount = expired.rows.length;
  if (expiredCount > 0) {
    await db.execute(
      sql.raw(
        `WITH expired AS (
           UPDATE users SET banned_until = NULL
           WHERE banned_until IS NOT NULL AND banned_until < now()
           RETURNING id
         )
         UPDATE ban_logs SET auto_expired = true, unbanned_at = COALESCE(expires_at, now())
         FROM expired
         WHERE ban_logs.unbanned_at IS NULL AND ban_logs.user_id = expired.id`,
      ),
    );
  }
  const result: CleanupResult = {
    deletedMessages: msg.rowCount ?? 0,
    deletedWelcome: welcome.rowCount ?? 0,
    expiredBans: expiredCount,
  };
  if (result.deletedMessages > 0 || result.deletedWelcome > 0 || result.expiredBans > 0) {
    console.log(
      `Цэвэрлэгээ: ${result.deletedMessages} өрөөний мессеж, ${result.deletedWelcome} угтах мессеж, ${result.expiredBans} бангийн хугацаа дууслаа.`,
    );
  }
  return result;
}

let started = false;

/** Сервер эхлэхэд нэг удаа + тогтмол давтамжтайгаар цэвэрлэгээг ажиллуулна.
    Давтамжийг CLEANUP_INTERVAL_MS орчноор өөрчилж болно (туршилтад хэрэглэнэ). */
export function startCleanup(): void {
  if (started) return;
  started = true;
  const intervalMs = Number(process.env.CLEANUP_INTERVAL_MS || DEFAULT_INTERVAL_MS);
  void runCleanup().catch((err) => console.error('Цэвэрлэгээний алдаа:', err));
  setInterval(() => {
    void runCleanup().catch((err) => console.error('Цэвэрлэгээний алдаа:', err));
  }, intervalMs);
}
