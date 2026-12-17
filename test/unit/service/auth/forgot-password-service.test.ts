import crypto from "crypto";
import { OtpPurpose } from "@prisma/client";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { AppError } from "../../../../src/util/app-error";
import { MailService } from "../../../../src/util/mail-service";

const otpSessionId = "22222222-2222-2222-2222-222222222222";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        otpVerification: {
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

describe("Forgot Password Service - Happy Path", () => {
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should normalize email, create RESET_PASSWORD OTP, send email, and return response payload", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({
            id: otpSessionId
        });
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const result = await AuthService.forgotPassword({
            email: "  WAYANSUDARMA@GMAIL.COM  "
        });

        expect(prisma.user.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { email: "wayansudarma@gmail.com" }
            })
        );

        expect(prisma.otpVerification.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    purpose: OtpPurpose.RESET_PASSWORD,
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
                purpose: OtpPurpose.RESET_PASSWORD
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

        expect(result).toEqual({
            otp_session_id: otpSessionId,
            purpose: "RESET PASSWORD",
            channel: "EMAIL",
            email_masked: "waya****@gmail.com",
            expires_in_seconds: 300
        });
    });
});

describe("Forgot Password Service - Error Handling (403, 404 & 500)", () => {
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should throw 404 and record NORMAL audit log with userId=null when email is not registered", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.forgotPassword({
                email: "tidakada@gmail.com"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Email tidak terdaftar dalam sistem",
            statusCode: 404
        });

        expect(prisma.otpVerification.create).not.toHaveBeenCalled();
        expect(MailService.sendOtpEmail).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: null,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: false
                })
            })
        );
    });

    it("should throw 403 and record SENSITIF audit log when user is inactive", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: false
        });

        await expect(
            AuthService.forgotPassword({
                email: "wayansudarma@gmail.com"
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Akun Anda dinonaktifkan, silakan hubungi administrator",
            statusCode: 403
        });

        expect(prisma.otpVerification.create).not.toHaveBeenCalled();
        expect(MailService.sendOtpEmail).not.toHaveBeenCalled();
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
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({
            id: otpSessionId
        });
        (MailService.sendOtpEmail as jest.Mock).mockRejectedValue(new Error("SMTP error"));

        await expect(
            AuthService.forgotPassword({
                email: "wayansudarma@gmail.com"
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