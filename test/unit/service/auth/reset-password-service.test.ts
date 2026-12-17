import crypto from "crypto";
import bcrypt from "bcrypt";
import { OtpPurpose } from "@prisma/client";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { AppError } from "../../../../src/util/app-error";

jest.mock("../../../../src/config/prisma", () => ({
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

describe("Reset Password Service - Happy Path", () => {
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

    it("should hash new password, update user, invalidate OTP token, revoke active sessions, and record SENSITIF audit log", async () => {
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
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 2 });

        await AuthService.resetPassword({
            resetToken: validToken,
            newPassword: "passwordbaru123"
        });

        expect(prisma.otpVerification.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    purpose: OtpPurpose.RESET_PASSWORD,
                    verifiedAt: { not: null },
                    otpHash: sha256Hex(validToken)
                })
            })
        );

        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(prisma.user.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: userId },
                data: expect.objectContaining({
                    passwordHash: expect.any(String)
                })
            })
        );

        const updatedPasswordHash = (prisma.user.update as jest.Mock).mock.calls[0][0].data.passwordHash;
        await expect(bcrypt.compare("passwordbaru123", updatedPasswordHash)).resolves.toBe(true);

        expect(prisma.otpVerification.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "otp-reset-1" },
                data: expect.objectContaining({
                    otpHash: ""
                })
            })
        );

        expect(prisma.userSession.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    userId,
                    revokedAt: null
                },
                data: expect.objectContaining({
                    revokedAt: expect.any(Date)
                })
            })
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
});

describe("Reset Password Service - Error Handling (401 & 403)", () => {
    const validToken = "rst_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c";
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should throw 401 when reset token prefix is invalid, record not found, or expired", async () => {
        await expect(
            AuthService.resetPassword({
                resetToken: "invalid_token_prefix",
                newPassword: "passwordbaru123"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Token reset kata sandi tidak valid atau sudah kedaluwarsa",
            statusCode: 401
        });

        expect(prisma.auditLog.create).not.toHaveBeenCalled();

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.resetPassword({
                resetToken: validToken,
                newPassword: "passwordbaru123"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Token reset kata sandi tidak valid atau sudah kedaluwarsa",
            statusCode: 401
        });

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

        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-reset-1",
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validToken),
            expiresAt: new Date(Date.now() - 10 * 1000),
            verifiedAt: new Date()
        });

        await expect(
            AuthService.resetPassword({
                resetToken: validToken,
                newPassword: "passwordbaru123"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Token reset kata sandi tidak valid atau sudah kedaluwarsa",
            statusCode: 401
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "SENSITIF",
                    isSuccess: false
                })
            })
        );
    });

    it("should throw 403 and record SENSITIF audit log when user is inactive", async () => {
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
            isActive: false
        });

        await expect(
            AuthService.resetPassword({
                resetToken: validToken,
                newPassword: "passwordbaru123"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Akun Anda dinonaktifkan, silakan hubungi administrator",
            statusCode: 403
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "SENSITIF",
                    isSuccess: false
                })
            })
        );
    });
});