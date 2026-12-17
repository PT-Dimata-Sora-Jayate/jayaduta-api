import crypto from "crypto";
import { OtpPurpose } from "@prisma/client";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { AppError } from "../../../../src/util/app-error";
import { MailService } from "../../../../src/util/mail-service";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        otpVerification: {
            findFirst: jest.fn(),
            create: jest.fn()
        },
        auditLog: {
            create: jest.fn()
        }
    }
}));

jest.mock("../../../../src/util/mail-service", () => ({
    MailService: {
        sendOtpEmail: jest.fn()
    }
}));

function sha256Hex(value: string): string {
    return crypto.createHash("sha256").update(value).digest("hex");
}

describe("Resend OTP Service - Happy Path & Cooldown", () => {
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeAll(() => {
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should create new OTP, send email, and return masked_email when no active OTP exists", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const result = await AuthService.resendOtp({
            userId,
            purpose: "LOGIN_OTP"
        });

        expect(prisma.otpVerification.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    purpose: OtpPurpose.LOGIN_NEW_DEVICE,
                    channel: "EMAIL",
                    otpHash: expect.any(String),
                    attemptCount: 0,
                    expiresAt: expect.any(Date)
                })
            })
        );

        const createdOtpData = (prisma.otpVerification.create as jest.Mock).mock.calls[0][0].data;
        expect(createdOtpData.otpHash).toHaveLength(64);
        expect(createdOtpData.otpHash).not.toBe(sha256Hex("000000"));

        expect(MailService.sendOtpEmail).toHaveBeenCalledWith(
            expect.objectContaining({
                to: "wayansudarma@gmail.com",
                otpCode: expect.stringMatching(/^\d{6}$/),
                expiresInSeconds: 300,
                purpose: OtpPurpose.LOGIN_NEW_DEVICE
            })
        );

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: true
                })
            })
        );

        expect(result).toEqual({
            otp_channel: "EMAIL",
            masked_email: expect.stringContaining("@gmail.com"),
            expires_in_seconds: 300
        });
    });

    it("should allow resend and keep SESSION_EXPIRED purpose when cooldown (>= 60s) has passed", async () => {
        const seventySecondsAgo = new Date(Date.now() - 70 * 1000);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-old",
            purpose: OtpPurpose.SESSION_EXPIRED,
            createdAt: seventySecondsAgo
        });
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const result = await AuthService.resendOtp({
            userId,
            purpose: "LOGIN_OTP"
        });

        expect(prisma.otpVerification.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    purpose: OtpPurpose.SESSION_EXPIRED,
                    channel: "EMAIL"
                })
            })
        );
        expect(MailService.sendOtpEmail).toHaveBeenCalledWith(
            expect.objectContaining({
                to: "wayansudarma@gmail.com",
                purpose: OtpPurpose.SESSION_EXPIRED
            })
        );
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(result.otp_channel).toBe("EMAIL");
    });

    it("should throw 429 and record failed audit log when resend is requested before 60 seconds cooldown", async () => {
        const twentySecondsAgo = new Date(Date.now() - 20 * 1000);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-recent",
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            createdAt: twentySecondsAgo
        });

        await expect(
            AuthService.resendOtp({
                userId,
                purpose: "LOGIN_OTP"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Mohon tunggu 60 detik sebelum meminta kirim ulang kode OTP",
            statusCode: 429
        });

        expect(prisma.otpVerification.create).not.toHaveBeenCalled();
        expect(MailService.sendOtpEmail).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: false
                })
            })
        );
    });
});

describe("Resend OTP Service - Error Handling (401, 403 & 500)", () => {
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should throw 401 when purpose is not LOGIN_OTP or user is not found", async () => {
        await expect(
            AuthService.resendOtp({
                userId
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
            statusCode: 401
        });

        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.resendOtp({
                userId,
                purpose: "LOGIN_OTP"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
            statusCode: 401
        });
    });

    it("should throw 403 and record SENSITIF audit log when user is inactive", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: false
        });

        await expect(
            AuthService.resendOtp({
                userId,
                purpose: "LOGIN_OTP"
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

    it("should throw 500 and record failed audit log when MailService.sendOtpEmail fails", async () => {
        const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockRejectedValue(new Error("SMTP error"));

        await expect(
            AuthService.resendOtp({
                userId,
                purpose: "LOGIN_OTP"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Gagal mengirim kode OTP melalui email, silakan coba lagi",
            statusCode: 500
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: false
                })
            })
        );

        consoleErrorSpy.mockRestore();
    });
});