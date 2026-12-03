// Чат — нэвтрэлт / сесс / эрх.
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from './db';
import { sessions, users } from './schema';
import type { Gender, Role } from '../../shared/src/types';

/** Ёс зүйн гэрээ бүрэн баталгаажсан эсэх — жижиг админ + том админ
    хоёул зөвшөөрсөн үед true. Хоёр дахь check орох мөчид жижиг админы
    бүх эрх (бандах + өнгө/фонт + бусдын бичлэг устгах) автоматаар идэвхжинэ. */
export function isAgreementComplete(miniAt: Date | null, adminAt: Date | null): boolean {
  return miniAt !== null && adminAt !== null;
}

/** Жижиг админы БАНДАХ эрх үр дүнтэй эсэх — хадгалагдсан эрх + гэрээ бүрэн. */
export function effectiveCanBan(user: AuthUser): boolean {
  return user.canBan && isAgreementComplete(user.agreementMiniAt, user.agreementAdminAt);
}

/** Жижиг админы ӨНГӨ/ФОНТ сонгох эрх үр дүнтэй эсэх — хадгалагдсан эрх + гэрээ бүрэн. */
export function effectiveCanStyle(user: AuthUser): boolean {
  return user.canStyle && isAgreementComplete(user.agreementMiniAt, user.agreementAdminAt);
}

/** Жижиг админ бусдын бичлэгийг устгах эрхтэй эсэх — moderator + гэрээ бүрэн. */
export function canModerateOthers(user: AuthUser): boolean {
  return user.role === 'moderator' && isAgreementComplete(user.agreementMiniAt, user.agreementAdminAt);
}

/** Хэрэглэгч бантай эсэх — байнга бан (banned) ЭСВЭЛ хугацаа нь дуусаагүй
    хугацаатай бан (bannedUntil ирээдүйд) байгаа үед true. Хугацаа нь
    өнгөрсөн бан нь бан гэж тооцогдохгүй (цэвэрлэгээний ажил баганыг арилгана). */
export function isBannedNow(banned: boolean, bannedUntil: Date | null): boolean {
  if (banned) return true;
  return bannedUntil !== null && bannedUntil.getTime() > Date.now();
}

/** Бандуулсан хэрэглэгчид харуулах мессеж — хугацааг Монгол цагаар бичнэ. */
export function banMessage(bannedUntil: Date | null): string {
  if (bannedUntil) {
    const when = bannedUntil.toLocaleString('mn-MN', {
      timeZone: 'Asia/Ulaanbaatar',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `Та ${when} хүртэл бантай байна. Том админтай холбогдоно уу`;
  }
  return 'Та байнга бантай байна. Том админтай холбогдоно уу';
}

/** req.user-д хавсаргадаг нэвтэрсэн хэрэглэгчийн мэдээлэл (нууц үггүй). */
export interface AuthUser {
  id: number;
  name: string;
  username: string;
  role: Role;
  /** Байнга бандуулсан эсэх. */
  banned: boolean;
  /** Хугацаатай бан дуусах цаг — байхгүй бол null. */
  bannedUntil: Date | null;
  canBan: boolean;
  /** Өнгө/фонт сонгох эрх олгосон эсэх (зөвхөн moderator-д хамаарна). */
  canStyle: boolean;
  /** Ёс зүйн гэрээ — жижиг админ өөрөө зөвшөөрсөн цаг — байхгүй бол null. */
  agreementMiniAt: Date | null;
  /** Ёс зүйн гэрээ — том админ тухайн жижиг админы гэрээг зөвшөөрсөн цаг. */
  agreementAdminAt: Date | null;
  avatar: string | null;
  /** Бичлэгийн өнгө ('#RRGGBB') — байхгүй бол null. */
  textColor: string | null;
  /** Сонгосон фонтын түлхүүр — эрхгүй үед хэрэглэгдэхгүй. */
  textFont: string | null;
  /** Тэнгэр элчийн тэмдэг — зөвхөн гоёлын тэмдэг, эрх дагалдахгүй. */
  isAngel: boolean;
  /** Нас (1–120) — зөвхөн профайл дээр харагдана, байхгүй бол null. */
  age: number | null;
  /** Хүйс ('male' | 'female') — зөвхөн профайл дээр харагдана, байхгүй бол null. */
  gender: Gender | null;
  lastSeenAt: Date | null;
  createdAt: Date;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Шинэ сесс үүсгэж токен буцаана. */
export async function createSession(userId: number): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  await db.insert(sessions).values({ token, userId });
  return token;
}

export async function deleteSession(token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.token, token));
}

function readBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token ? token : null;
}

async function loadUserByToken(token: string): Promise<AuthUser | null> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      role: users.role,
      banned: users.banned,
      bannedUntil: users.bannedUntil,
      canBan: users.canBan,
      canStyle: users.canStyle,
      agreementMiniAt: users.agreementMiniAt,
      agreementAdminAt: users.agreementAdminAt,
      avatar: users.avatar,
      textColor: users.textColor,
      textFont: users.textFont,
      isAngel: users.isAngel,
      age: users.age,
      gender: users.gender,
      lastSeenAt: users.lastSeenAt,
      createdAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.token, token))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { ...row, role: row.role as Role, gender: row.gender as Gender | null };
}

/** Нэвтэрсэн хэрэглэгчийг ачаалж req.user-д хавсаргана. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = readBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Нэвтрэх шаардлагатай байна' });
    return;
  }
  const user = await loadUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Сесс хүчингүй болсон байна. Дахин нэвтэрнэ үү' });
    return;
  }
  if (isBannedNow(user.banned, user.bannedUntil)) {
    // Бандуулсан хэрэглэгчийн хуучин сесс ч хүчингүй болно.
    // Клиент бандуулсан гэдгийг таньж, бангийн мэдэгдэл харуулна.
    res.status(401).json({
      error: banMessage(user.bannedUntil),
      banned: true,
      bannedUntil: user.bannedUntil ? user.bannedUntil.toISOString() : null,
    });
    return;
  }
  req.user = user;
  next();
}

/** Зөвхөн том админ. requireAuth-ийн дараа залгана. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Нэвтрэх шаардлагатай байна' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Энэ үйлдлийг зөвхөн том админ хийх боломжтой' });
    return;
  }
  next();
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const USERNAME_RE = /^[A-Za-z0-9._-]+$/;

// ---------------------------------------------------------------- нас, хүйс
// Хоёр талбар хоёул сонголттой — өгөөгүй / хоосон / null бол NULL.
// Насыг тоо эсвэл тоон мөрөөр хүлээнэ (клиентийн number input нь JSON
// тоо илгээнэ); бүхэл тоо 1–120 байх ёстой, бусад нь 400.
// Хүйс нь яг 'male' эсвэл 'female' байх ёстой, бусад нь 400.

/** Нэг насны утгыг шалгаж, бүхэл тоо (1–120) эсвэл null буцаана. */
export function parseAge(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') {
    throw new HttpError(400, 'Нас 1–120 хооронд бүхэл тоо байх ёстой');
  }
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(n) || n < 1 || n > 120) {
    throw new HttpError(400, 'Нас 1–120 хооронд бүхэл тоо байх ёстой');
  }
  return n;
}

/** Нэг хүйсийн утгыг шалгаж, 'male' | 'female' эсвэл null буцаана. */
export function parseGender(value: unknown): Gender | null {
  if (value === undefined || value === null || value === '') return null;
  if (value !== 'male' && value !== 'female') {
    throw new HttpError(400, 'Хүйс нь Эрэгтэй эсвэл Эмэгтэй байх ёстой');
  }
  return value;
}

/** Биеэс нас, хүйс хоёрыг зэрэг шалгана — бүртгэлд хэрэглэнэ. */
export function parseAgeGender(body: unknown): { age: number | null; gender: Gender | null } {
  const b = (body ?? {}) as { age?: unknown; gender?: unknown };
  return { age: parseAge(b.age), gender: parseGender(b.gender) };
}

/**
 * Хэрэглэгч бүртгэнэ. Хүснэгтийн АНХНЫ хэрэглэгч 'admin' (том админ),
 * дараагийнх нь 'member' болно. Эрх дээшлүүлэх үйлдэл зөвхөн админд
 * (жижиг админ олгох/хураах) байгаа — өөрөө админ болох зам байхгүй.
 */
export async function registerUser(
  name: string,
  username: string,
  password: string,
  profile?: { age?: number | null; gender?: Gender | null },
): Promise<AuthUser> {
  const cleanName = (name ?? '').trim();
  const cleanUsername = (username ?? '').trim();
  if (cleanName.length < 1 || cleanName.length > 60) {
    throw new HttpError(400, 'Нэр 1–60 тэмдэгт байх ёстой');
  }
  if (cleanUsername.length < 3 || cleanUsername.length > 30 || !USERNAME_RE.test(cleanUsername)) {
    throw new HttpError(
      400,
      'Нэвтрэх нэр 3–30 тэмдэгт байх ба зөвхөн үсэг, тоо, цэг, доогуур зураас, зураас агуулна',
    );
  }
  if (!password || password.length < 8) {
    throw new HttpError(400, 'Нууц үг хамгийн багадаа 8 тэмдэгт байх ёстой');
  }

  const passwordHash = await hashPassword(password);
  const now = new Date();
  // Анхны бүртгэлийн race: хоёр хүн зэрэг бүртгүүлэхэд хоёул хоосон
  // хүснэгт харж, хоёул 'admin' болохоос сэргийлж бүртгэлийг бүхэлд нь
  // advisory lock + гүйлгээнд хийнэ. Нөөц хамгаалалт нь DB түвшний
  // хэсэгчилсэн unique index (0010) — давхардсан тохиолдолд 409 буцаана.
  try {
    const inserted = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(20261202)`);
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, cleanUsername))
        .limit(1);
      if (existing.length > 0) {
        throw new HttpError(409, 'Энэ нэвтрэх нэр аль хэдийн бүртгэгдсэн байна');
      }
      const all = await tx.select({ id: users.id }).from(users).limit(1);
      const role: Role = all.length === 0 ? 'admin' : 'member';
      const rows = await tx
        .insert(users)
        .values({ name: cleanName, username: cleanUsername, passwordHash, role, lastSeenAt: now, age: profile?.age ?? null, gender: profile?.gender ?? null })
        .returning({ id: users.id, name: users.name, username: users.username, role: users.role, banned: users.banned, bannedUntil: users.bannedUntil, canBan: users.canBan, canStyle: users.canStyle, agreementMiniAt: users.agreementMiniAt, agreementAdminAt: users.agreementAdminAt, avatar: users.avatar, textColor: users.textColor, textFont: users.textFont, isAngel: users.isAngel, age: users.age, gender: users.gender, lastSeenAt: users.lastSeenAt, createdAt: users.createdAt });
      return rows[0];
    });
    return { ...inserted, role: inserted.role as Role, gender: inserted.gender as Gender | null };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    // Олон instance зэрэг ажиллаж, unique index зөрчигдсөн бол давхардсан
    // бүртгэл гэж үзэж 409 буцаана (500 биш).
    const code = (err as { code?: unknown })?.code;
    if (code === '23505') {
      throw new HttpError(409, 'Энэ нэвтрэх нэр аль хэдийн бүртгэгдсэн байна');
    }
    throw err;
  }
}
