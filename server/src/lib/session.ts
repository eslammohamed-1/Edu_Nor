import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../db.js';
import type { Env } from '../env.js';
import { setRefreshCookie } from './refreshCookie.js';
import { hashRefreshToken, randomRefreshToken, signAccessToken } from './tokens.js';

function newSessionRow(env: Env, req: FastifyRequest) {
  const refreshToken = randomRefreshToken();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + env.JWT_REFRESH_EXPIRES_DAYS);
  return {
    refreshToken,
    row: {
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt,
      ip: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null
    }
  };
}

function sendSession(
  env: Env,
  reply: FastifyReply,
  user: { id: string; role: Role },
  refreshToken: string
): string {
  setRefreshCookie(reply, refreshToken, env.JWT_REFRESH_EXPIRES_DAYS, env.COOKIE_SECURE);
  return signAccessToken({ sub: user.id, role: user.role }, env.JWT_SECRET, env.JWT_ACCESS_EXPIRES_SEC);
}

/** يفتح جلسة جديدة: يحفظ refresh token ويضعه في الكوكي، ويرجع access token. */
export async function startSession(
  env: Env,
  req: FastifyRequest,
  reply: FastifyReply,
  user: { id: string; role: Role }
): Promise<string> {
  const { refreshToken, row } = newSessionRow(env, req);
  await prisma.refreshToken.create({ data: { ...row, userId: user.id } });
  return sendSession(env, reply, user, refreshToken);
}

/**
 * يستبدل refresh token بآخر على نفس الصف في أمر واحد، حتى لا تفلت جلسة تتجدد
 * في نفس لحظة إلغاء الجلسات. يرجع null لو التوكن اتستخدم أو اتلغى.
 */
export async function rotateSession(
  env: Env,
  req: FastifyRequest,
  reply: FastifyReply,
  user: { id: string; role: Role },
  current: { id: string; tokenHash: string }
): Promise<string | null> {
  const { refreshToken, row } = newSessionRow(env, req);
  const rotated = await prisma.refreshToken.updateMany({
    where: { id: current.id, tokenHash: current.tokenHash },
    data: { ...row, createdAt: new Date() }
  });
  return rotated.count === 1 ? sendSession(env, reply, user, refreshToken) : null;
}

/**
 * ينهي كل جلسات المستخدم ويبطل روابط استعادة كلمة المرور المعلّقة.
 * الـ access token الصادر بالفعل يفضل صالحًا حتى انتهاء مدته القصيرة (JWT_ACCESS_EXPIRES_SEC).
 */
export async function revokeUserSessions(
  db: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  await db.refreshToken.deleteMany({ where: { userId } });
  await db.passwordResetToken.deleteMany({ where: { userId, usedAt: null } });
}
