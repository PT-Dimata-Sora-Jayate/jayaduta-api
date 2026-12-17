import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import { verifyAccessToken } from "../util/jwt";

const OPERATOR_IDLE_TIMEOUT_SECONDS = 900; // 15 menit tanpa aktivitas -> auto logout

declare global {
    namespace Express {
        interface Request {
            user?: {
                userId: string;
                role: string;
                purpose?: "LOGIN_OTP";
                sessionId?: string;
            };
        }
    }
}

function isOperatorRole(role: string): boolean {
    return role === "OPERATOR DESA" || role === "OPERATOR_DESA" ||
           role === "OPERATOR DUKCAPIL" || role === "OPERATOR_DUKCAPIL" ||
           role === "ADMIN SISTEM" || role === "ADMIN_SISTEM";
}

export const authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction
): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
        return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
    }

    try {
        const payload = verifyAccessToken(token);
        const now = new Date();

        const user = await prisma.user.findUnique({
            where: { id: payload.userId },
            select: {
                id: true,
                role: true,
                isActive: true
            }
        });

        if (!user) {
            return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
        }

        if (!user.isActive) {
            return next(new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403));
        }

        if (isOperatorRole(String(user.role))) {
            if (!payload.sessionId) {
                return next(new AppError("Sesi login tidak valid atau telah berakhir, silakan login ulang", 401));
            }

            const session = await prisma.userSession.findUnique({
                where: { id: payload.sessionId }
            });

            if (!session || session.userId !== user.id || session.revokedAt !== null || session.expiresAt <= now) {
                return next(new AppError("Sesi login telah berakhir atau akun sedang digunakan di perangkat/browser lain", 401));
            }

            const lastActiveTime = (session as { lastActivityAt?: Date; updatedAt?: Date }).lastActivityAt
                ?? (session as { updatedAt?: Date }).updatedAt
                ?? session.createdAt;
            const idleSeconds = Math.floor((now.getTime() - new Date(lastActiveTime).getTime()) / 1000);

            if (idleSeconds > OPERATOR_IDLE_TIMEOUT_SECONDS) {
                await prisma.userSession.update({
                    where: { id: session.id },
                    data: { revokedAt: now }
                });
                return next(new AppError("Sesi berakhir karena tidak ada aktivitas, silakan login ulang", 401));
            }


            // await prisma.userSession.update({
            //     where: { id: session.id },
            //     data: {
            //         updatedAt: now
            //     }
            // });

        }

        req.user = {
            userId: payload.userId,
            role: String(user.role),
            ...(payload.purpose ? { purpose: payload.purpose } : {}),
            ...(payload.sessionId ? { sessionId: payload.sessionId } : {})
        };

        next();
    } catch (_error) {
        return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
    }
};