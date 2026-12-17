import bcrypt from "bcrypt";
import { OtpPurpose } from "@prisma/client";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { encryptText, hashNik } from "../../../../src/util/crypto-helper";
import { MailService } from "../../../../src/util/mail-service";
import { AppError } from "../../../../src/util/app-error";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findFirst: jest.fn()
        },
        userSession: {
            findFirst: jest.fn(),
            update: jest.fn()
        },
        otpVerification: {
            create: jest.fn()
        },
        auditLog: {
            create: jest.fn(),
            findMany: jest.fn()
        }
    }
}));

jest.mock("../../../../src/util/mail-service", () => ({
    MailService: {
        sendOtpEmail: jest.fn()
    }
}));

const testUserId = "11111111-1111-1111-1111-111111111111";

describe("Autentikasi Gagal (401 & 403)", () => {
    const plainNik = "5102933980000271";
    const plainPassword = "password123";
    let hashedPassword: string;

    beforeAll(async () => {
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        hashedPassword = await bcrypt.hash(plainPassword, 10);
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
        (prisma.auditLog.findMany as jest.Mock).mockResolvedValue([]);
    });

    it("should throw 401 and record NORMAL audit log with userId=null when user with role MASYARAKAT is not found", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.login({
                body: {
                    identifier: plainNik,
                    password: plainPassword,
                    deviceFingerprint: "device-fp-001"
                }
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "NIK/Email atau kata sandi salah",
            statusCode: 401
        });

        expect(prisma.user.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    role: "MASYARAKAT",
                    nikHash: hashNik(plainNik)
                }
            })
        );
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

    it("should throw 401 and record NORMAL audit log when password is invalid within threshold", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: testUserId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            fullName: "I Wayan Sudarma",
            passwordHash: hashedPassword,
            isActive: true
        });

        (prisma.auditLog.findMany as jest.Mock).mockResolvedValue([
            { isSuccess: false, description: "Percobaan login masyarakat gagal (2x beruntun): kata sandi salah" },
            { isSuccess: false, description: "Percobaan login masyarakat gagal (1x beruntun): kata sandi salah" }
        ]);

        await expect(
            AuthService.login({
                body: {
                    identifier: "wayansudarma@gmail.com",
                    password: "wrong-password",
                    deviceFingerprint: "device-fp-001"
                }
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "NIK/Email atau kata sandi salah",
            statusCode: 401
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: testUserId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: false
                })
            })
        );
    });

    it("should throw 401 and record ANOMALI audit log when consecutive wrong passwords exceed 5 attempts", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: testUserId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            fullName: "I Wayan Sudarma",
            passwordHash: hashedPassword,
            isActive: true
        });

        // 5 kegagalan sebelumnya + percobaan saat ini = 6x beruntun (> 5)
        (prisma.auditLog.findMany as jest.Mock).mockResolvedValue([
            { isSuccess: false, description: "Percobaan login masyarakat gagal (5x beruntun): kata sandi salah" },
            { isSuccess: false, description: "Percobaan login masyarakat gagal (4x beruntun): kata sandi salah" },
            { isSuccess: false, description: "Percobaan login masyarakat gagal (3x beruntun): kata sandi salah" },
            { isSuccess: false, description: "Percobaan login masyarakat gagal (2x beruntun): kata sandi salah" },
            { isSuccess: false, description: "Percobaan login masyarakat gagal (1x beruntun): kata sandi salah" }
        ]);

        await expect(
            AuthService.login({
                body: {
                    identifier: "wayansudarma@gmail.com",
                    password: "wrong-password",
                    deviceFingerprint: "device-fp-001"
                }
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "NIK/Email atau kata sandi salah",
            statusCode: 401
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: testUserId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "ANOMALI",
                    isSuccess: false
                })
            })
        );
    });

    it("should throw 403 and record SENSITIF audit log when user account is inactive", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: testUserId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            fullName: "I Wayan Sudarma",
            passwordHash: hashedPassword,
            isActive: false
        });

        await expect(
            AuthService.login({
                body: {
                    identifier: plainNik,
                    password: plainPassword,
                    deviceFingerprint: "device-fp-001"
                }
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Akun Anda dinonaktifkan, silakan hubungi administrator",
            statusCode: 403
        });

        expect(prisma.userSession.findFirst).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: testUserId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "SENSITIF",
                    isSuccess: false
                })
            })
        );
    });
});

describe("Sesi Kedaluwarsa & Kegagalan Kirim OTP", () => {
    const plainNik = "5102933980000271";
    const plainPassword = "password123";
    let hashedPassword: string;

    beforeAll(async () => {
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        hashedPassword = await bcrypt.hash(plainPassword, 10);
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
        (prisma.auditLog.findMany as jest.Mock).mockResolvedValue([]);
    });

    it("should create OTP with SESSION_EXPIRED purpose when trusted session has expired", async () => {
        const pastDate = new Date(Date.now() - 60 * 60 * 1000);

        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: testUserId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            fullName: "I Wayan Sudarma",
            passwordHash: hashedPassword,
            isActive: true
        });

        (prisma.userSession.findFirst as jest.Mock).mockResolvedValue({
            id: "22222222-2222-2222-2222-222222222222",
            isDeviceTrusted: true,
            revokedAt: null,
            expiresAt: pastDate
        });

        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const result = await AuthService.login({
            body: {
                identifier: plainNik,
                password: plainPassword,
                deviceFingerprint: "trusted-expired-device"
            }
        });

        expect(result.data.requires_otp).toBe(true);
        expect(prisma.otpVerification.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    purpose: OtpPurpose.SESSION_EXPIRED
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
    });

    it("should throw 500 and record failed audit log when MailService.sendOtpEmail fails", async () => {
        const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: testUserId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            fullName: "I Wayan Sudarma",
            passwordHash: hashedPassword,
            isActive: true
        });

        (prisma.userSession.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockRejectedValue(new Error("SMTP timeout"));

        await expect(
            AuthService.login({
                body: {
                    identifier: plainNik,
                    password: plainPassword,
                    deviceFingerprint: "new-device-001"
                }
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Gagal mengirim kode OTP melalui email, silakan coba lagi",
            statusCode: 500
        });

        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: testUserId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: false
                })
            })
        );

        consoleErrorSpy.mockRestore();
    });
});