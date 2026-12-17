import crypto from "crypto";
import request from "supertest";
import { OtpPurpose } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        otpVerification: {
            findFirst: jest.fn(),
            update: jest.fn()
        },
        user: {
            findUnique: jest.fn(),
            update: jest.fn()
        },
        userSession: {
            updateMany: jest.fn()
        },
        auditLog: {
            create: jest.fn()
        },
        $transaction: jest.fn()
    }
}));

function sha256Hex(value: string): string {
    return crypto.createHash("sha256").update(value).digest("hex");
}

describe("POST /api/v1/auth/reset-password", () => {
    const validToken = "rst_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c";
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
        (prisma.$transaction as jest.Mock).mockImplementation(async (ops: unknown[]) => {
            if (Array.isArray(ops)) {
                return Promise.all(ops);
            }
            return ops;
        });
    });

    it("should return 200, update password, and record SENSITIF audit log when request is valid", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-reset-1",
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validToken),
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            verifiedAt: new Date()
        });
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            isActive: true
        });
        (prisma.user.update as jest.Mock).mockResolvedValue({});
        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

        const res = await request(app)
            .post("/api/v1/auth/reset-password")
            .send({
                reset_token: validToken,
                new_password: "passwordbaru123",
                confirm_password: "passwordbaru123"
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe(
            "Kata sandi berhasil diperbarui. Silahkan masuk menggunakan kata sandi baru Anda"
        );
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "SENSITIF",
                    isSuccess: true
                })
            })
        );
    });

    it("should return 400 when validation fails", async () => {
        const res = await request(app)
            .post("/api/v1/auth/reset-password")
            .send({
                reset_token: validToken,
                new_password: "123",
                confirm_password: "456"
            });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBeDefined();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it("should return 401 and record SENSITIF audit log when reset_token is invalid or expired", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);

        const res = await request(app)
            .post("/api/v1/auth/reset-password")
            .send({
                reset_token: validToken,
                new_password: "passwordbaru123",
                confirm_password: "passwordbaru123"
            });

        expect(res.status).toBe(401);
        expect(res.body.errors).toBe(
            "Token reset kata sandi tidak valid atau sudah kedaluwarsa"
        );
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: null,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "SENSITIF",
                    isSuccess: false
                })
            })
        );
    });
});