import crypto from "crypto";
import { OtpPurpose } from "@prisma/client";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { encryptText } from "../../../../src/util/crypto-helper";
import { AppError } from "../../../../src/util/app-error";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        otpVerification: {
            findFirst: jest.fn(),
            update: jest.fn()
        },
        user: {
            findUnique: jest.fn()
        },
        userSession: {
            findFirst: jest.fn(),
            create: jest.fn(),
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

describe("Verifikasi OTP Service - Happy Path & Session", () => {
    const plainNik = "5102933980000271";
    const validOtp = "482910";
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeAll(() => {
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should mark OTP verified, create trusted session when none exists, and return tokens + user", async () => {
        const futureDate = new Date(Date.now() + 5 * 60 * 1000);

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-1",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: futureDate,
            verifiedAt: null
        });

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            fullName: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            isActive: true
        });

        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});
        (prisma.userSession.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.userSession.create as jest.Mock).mockResolvedValue({});

        const result = await AuthService.verifyOtp({
            userId,
            purpose: "LOGIN_OTP",
            deviceFingerprint: "device-fp-new",
            otpCode: validOtp,
            deviceInfo: "Mozilla/5.0",
            ipAddress: "127.0.0.1"
        });

        expect(prisma.otpVerification.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "otp-1" },
                data: expect.objectContaining({ verifiedAt: expect.any(Date) })
            })
        );
        expect(prisma.userSession.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    deviceFingerprint: "device-fp-new",
                    isDeviceTrusted: true,
                    deviceInfo: "Mozilla/5.0",
                    ipAddress: "127.0.0.1"
                })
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
        expect(result).toMatchObject({
            access_token: expect.any(String),
            refresh_token: expect.any(String),
            user: {
                id: userId,
                role: "MASYARAKAT",
                nik: plainNik,
                full_name: "I Wayan Sudarma",
                email: "wayansudarma@gmail.com",
                username: "wayansudarma"
            }
        });
    });

    it("should update existing session with isDeviceTrusted=true and revokedAt=null when session exists", async () => {
        const futureDate = new Date(Date.now() + 5 * 60 * 1000);

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-2",
            userId,
            purpose: OtpPurpose.SESSION_EXPIRED,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: futureDate,
            verifiedAt: null
        });

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            fullName: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            isActive: true
        });

        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});
        (prisma.userSession.findFirst as jest.Mock).mockResolvedValue({ id: "session-1" });
        (prisma.userSession.update as jest.Mock).mockResolvedValue({});

        await AuthService.verifyOtp({
            userId,
            purpose: "LOGIN_OTP",
            deviceFingerprint: "device-fp-existing",
            otpCode: validOtp,
            deviceInfo: null,
            ipAddress: null
        });

        expect(prisma.userSession.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "session-1" },
                data: expect.objectContaining({
                    isDeviceTrusted: true,
                    revokedAt: null
                })
            })
        );
        expect(prisma.userSession.create).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    });
});

describe("Verifikasi OTP Service - Error Handling (400, 401 & 403)", () => {
    const plainNik = "5102933980000271";
    const validOtp = "482910";
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeAll(() => {
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should throw 401 when purpose is not LOGIN_OTP or no active OTP record exists", async () => {
        await expect(
            AuthService.verifyOtp({
                userId,
                deviceFingerprint: "device-fp-001",
                otpCode: validOtp,
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
            statusCode: 401
        });

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.verifyOtp({
                userId,
                purpose: "LOGIN_OTP",
                deviceFingerprint: "device-fp-001",
                otpCode: validOtp,
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang",
            statusCode: 401
        });
    });

    it("should throw 400 when OTP is expired", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-expired",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: new Date(Date.now() - 1000),
            verifiedAt: null
        });

        await expect(
            AuthService.verifyOtp({
                userId,
                purpose: "LOGIN_OTP",
                deviceFingerprint: "device-fp-001",
                otpCode: validOtp,
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Kode OTP telah kedaluwarsa",
            statusCode: 400
        });
    });

    it("should throw 400, increment attemptCount, and record failed audit log when OTP code is wrong", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-wrong",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 1,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });
        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});

        await expect(
            AuthService.verifyOtp({
                userId,
                purpose: "LOGIN_OTP",
                deviceFingerprint: "device-fp-001",
                otpCode: "000000",
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Kode yang anda masukkan salah, pastikan kode sudah benar",
            statusCode: 400
        });

        expect(prisma.otpVerification.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "otp-wrong" },
                data: { attemptCount: { increment: 1 } }
            })
        );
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

    it("should throw 400 and record ANOMALI audit log when attemptCount already reached limit", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-max",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 5,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });

        await expect(
            AuthService.verifyOtp({
                userId,
                purpose: "LOGIN_OTP",
                deviceFingerprint: "device-fp-001",
                otpCode: validOtp,
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Batas percobaan kode OTP telah terlampaui, silakan login ulang",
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

    it("should throw 403 and record SENSITIF audit log when user is inactive", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-inactive-user",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            fullName: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            isActive: false
        });

        await expect(
            AuthService.verifyOtp({
                userId,
                purpose: "LOGIN_OTP",
                deviceFingerprint: "device-fp-001",
                otpCode: validOtp,
                deviceInfo: null,
                ipAddress: null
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