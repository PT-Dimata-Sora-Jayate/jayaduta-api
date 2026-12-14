import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { authenticate } from "../../../src/middleware/authenticate";
import { prisma } from "../../../src/config/prisma";
import { AppError } from "../../../src/util/app-error";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        userSession: {
            findUnique: jest.fn(),
            update: jest.fn()
        }
    }
}));

function makeToken(payload: Record<string, unknown>): string {
    const secret = process.env.JWT_ACCESS_SECRET || "fallback_access_secret";
    return jwt.sign(payload, secret, { expiresIn: "1h" });
}

describe("Middleware authenticate - Operator Session Rules", () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "33333333-3333-4333-8333-333333333333";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should reject with 401 when session was revoked due to login on another device/browser", async () => {
        const token = makeToken({
            userId,
            role: "OPERATOR_DESA",
            sessionId
        });

        const req = {
            headers: { authorization: `Bearer ${token}` }
        } as unknown as Request;
        const res = {} as Response;
        const next = jest.fn() as NextFunction;

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "OPERATOR_DESA",
            isActive: true
        });
        (prisma.userSession.findUnique as jest.Mock).mockResolvedValue({
            id: sessionId,
            userId,
            revokedAt: new Date(),
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            updatedAt: new Date(),
            createdAt: new Date()
        });

        await authenticate(req, res, next);

        expect(next).toHaveBeenCalledTimes(1);
        const err = (next as jest.Mock).mock.calls[0][0] as AppError;
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(401);
        expect(err.message).toBe(
            "Sesi login telah berakhir atau akun sedang digunakan di perangkat/browser lain"
        );
    });

    it("should revoke session and reject with 401 when operator is idle for more than 15 minutes (900s)", async () => {
        const token = makeToken({
            userId,
            role: "OPERATOR_DESA",
            sessionId
        });

        const sixteenMinutesAgo = new Date(Date.now() - 16 * 60 * 1000);

        const req = {
            headers: { authorization: `Bearer ${token}` }
        } as unknown as Request;
        const res = {} as Response;
        const next = jest.fn() as NextFunction;

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "OPERATOR_DESA",
            isActive: true
        });
        (prisma.userSession.findUnique as jest.Mock).mockResolvedValue({
            id: sessionId,
            userId,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            updatedAt: sixteenMinutesAgo,
            createdAt: sixteenMinutesAgo
        });
        (prisma.userSession.update as jest.Mock).mockResolvedValue({});

        await authenticate(req, res, next);

        expect(prisma.userSession.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: sessionId },
                data: expect.objectContaining({
                    revokedAt: expect.any(Date)
                })
            })
        );
        expect(next).toHaveBeenCalledTimes(1);
        const err = (next as jest.Mock).mock.calls[0][0] as AppError;
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(401);
        expect(err.message).toBe(
            "Sesi berakhir karena tidak ada aktivitas, silakan login ulang"
        );
    });

    it("should allow request and update session activity when idle time is within 15 minutes", async () => {
        const token = makeToken({
            userId,
            role: "OPERATOR_DESA",
            sessionId
        });

        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

        const req = {
            headers: { authorization: `Bearer ${token}` }
        } as unknown as Request;
        const res = {} as Response;
        const next = jest.fn() as NextFunction;

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "OPERATOR_DESA",
            isActive: true
        });
        (prisma.userSession.findUnique as jest.Mock).mockResolvedValue({
            id: sessionId,
            userId,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            updatedAt: fiveMinutesAgo,
            createdAt: fiveMinutesAgo
        });
        (prisma.userSession.update as jest.Mock).mockResolvedValue({});

        await authenticate(req, res, next);

        expect(prisma.userSession.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: sessionId },
                data: expect.objectContaining({
                    updatedAt: expect.any(Date)
                })
            })
        );
        expect(req.user).toEqual({
            userId,
            role: "OPERATOR_DESA",
            sessionId
        });
        expect(next).toHaveBeenCalledWith();
    });
});