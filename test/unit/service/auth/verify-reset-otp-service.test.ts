import crypto from "crypto";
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
        auditLog: {
            create: jest.fn()
        }
    }
}));

function sha256Hex(value: string): string {
    return crypto.createHash("sha256").update(value).digest("hex");
}

describe("Verify Reset Password OTP Service - Happy Path", () => {
    const otpSessionId = "22222222-2222-4222-8222-222222222222";
    const userId = "11111111-1111-1111-1111-111111111111";
    const validOtp = "482910";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should mark OTP verified, save resetTokenHash & resetExpiresAt, and return reset_token", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: otpSessionId,
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });
        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});

        const result = await AuthService.verifyResetOtp({
            otpSessionId,
            otpCode: validOtp
        });

        expect(prisma.otpVerification.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    id: otpSessionId,
                    purpose: OtpPurpose.RESET_PASSWORD,
                    verifiedAt: null
                }
            })
        );

        expect(prisma.otpVerification.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: otpSessionId },
                data: expect.objectContaining({
                    verifiedAt: expect.any(Date),
                    otpHash: expect.any(String),
                    expiresAt: expect.any(Date)
                })
            })
        );

        const updateData = (prisma.otpVerification.update as jest.Mock).mock.calls[0][0].data;
        expect(updateData.otpHash).toHaveLength(64);
        expect(updateData.otpHash).toBe(sha256Hex(result.reset_token));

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

        expect(result).toEqual({
            reset_token: expect.any(String),
            expires_in_seconds: 600
        });
        expect(result.reset_token.length).toBeGreaterThan(0);
    });
});

describe("Verify Reset Password OTP Service - Error Handling (400)", () => {
    const otpSessionId = "22222222-2222-4222-8222-222222222222";
    const userId = "11111111-1111-1111-1111-111111111111";
    const validOtp = "482910";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should throw 400 when OTP session is not found or already verified", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.verifyResetOtp({
                otpSessionId,
                otpCode: validOtp
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Kode yang anda masukkan salah, pastikan kode sudah benar",
            statusCode: 400
        });

        expect(prisma.otpVerification.update).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it("should throw 400 when OTP is expired", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: otpSessionId,
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: new Date(Date.now() - 10 * 1000),
            verifiedAt: null
        });

        await expect(
            AuthService.verifyResetOtp({
                otpSessionId,
                otpCode: validOtp
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Kode OTP telah kedaluwarsa",
            statusCode: 400
        });

        expect(prisma.otpVerification.update).not.toHaveBeenCalled();
    });

    it("should increment attemptCount, record SENSITIF audit log, and throw 400 when otp_code is incorrect", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: otpSessionId,
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validOtp),
            attemptCount: 1,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });
        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});

        await expect(
            AuthService.verifyResetOtp({
                otpSessionId,
                otpCode: "999999"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Kode yang anda masukkan salah, pastikan kode sudah benar",
            statusCode: 400
        });

        expect(prisma.otpVerification.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: otpSessionId },
                data: {
                    attemptCount: { increment: 1 }
                }
            })
        );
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

    it("should record ANOMALI audit log and throw 400 when attemptCount has reached limit", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: otpSessionId,
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validOtp),
            attemptCount: 5,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });

        await expect(
            AuthService.verifyResetOtp({
                otpSessionId,
                otpCode: validOtp
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Kode yang anda masukkan salah, pastikan kode sudah benar",
            statusCode: 400
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "ANOMALI",
                    isSuccess: false
                })
            })
        );
    });
});