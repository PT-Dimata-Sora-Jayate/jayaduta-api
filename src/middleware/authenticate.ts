
import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import { verifyAccessToken } from "../util/jwt";

const OPERATOR_IDLE_TIMEOUT_SECONDS = 900; // 15 menit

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
    return [
        "OPERATOR DESA",
        "OPERATOR_DESA",
        "OPERATOR DUKCAPIL",
        "OPERATOR_DUKCAPIL",
        "ADMIN SISTEM",
        "ADMIN_SISTEM"
    ].includes(role);
}

export const authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction
): Promise<void> => {

    const authHeader = req.headers.authorization;

    // Validasi Authorization Header
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return next(
            new AppError(
                "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
                401
            )
        );
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
        return next(
            new AppError(
                "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
                401
            )
        );
    }

    try {

        // 1. Verifikasi Access Token
        const payload = verifyAccessToken(token);
        const now = new Date();

        // 2. Periksa keberadaan dan status user
        const user = await prisma.user.findUnique({
            where: {
                id: payload.userId
            },
            select: {
                id: true,
                role: true,
                isActive: true
            }
        });

        if (!user) {
            return next(
                new AppError(
                    "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
                    401
                )
            );
        }

        if (!user.isActive) {
            return next(
                new AppError(
                    "Akun Anda dinonaktifkan, silakan hubungi administrator",
                    403
                )
            );
        }

        // 3. Validasi sesi khusus operator
        if (isOperatorRole(String(user.role))) {

            if (!payload.sessionId) {
                return next(
                    new AppError(
                        "Sesi login tidak valid atau telah berakhir, silakan login ulang",
                        401
                    )
                );
            }

            // 4. Atomic validation dan update aktivitas
            const idleLimit = new Date(
                now.getTime() -
                OPERATOR_IDLE_TIMEOUT_SECONDS * 1000
            );

            const session = await prisma.userSession.updateMany({
                where: {
                    id: payload.sessionId,
                    userId: user.id,
                    revokedAt: null,
                    expiresAt: {
                        gt: now
                    },
                    updatedAt: {
                        gt: idleLimit
                    }
                },
                data: {
                    updatedAt: now
                }
            });

            // 5. Jika tidak ada sesi yang memenuhi kondisi
            if (session.count === 0) {

                return next(
                    new AppError(
                        "Sesi telah berakhir atau tidak ada aktivitas selama 15 menit, silakan login ulang",
                        401
                    )
                );
            }
        }

        // 6. Set informasi user ke Express Request
        req.user = {
            userId: payload.userId,
            role: String(user.role),
            ...(payload.purpose
                ? { purpose: payload.purpose }
                : {}),
            ...(payload.sessionId
                ? { sessionId: payload.sessionId }
                : {})
        };

        return next();

    } catch (_error) {

        return next(
            new AppError(
                "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
                401
            )
        );
    }
};
