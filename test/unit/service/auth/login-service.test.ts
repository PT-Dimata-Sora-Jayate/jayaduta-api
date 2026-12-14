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
        }
    }
}));

jest.mock("../../../../src/util/mail-service", () => ({
    MailService: {
        sendOtpEmail: jest.fn()
    }
}));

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
    });

    it("should throw 401 when user with role MASYARAKAT is not found", async () => {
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
    });

    it("should throw 401 when password is invalid", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            fullName: "I Wayan Sudarma",
            passwordHash: hashedPassword,
            isActive: true
        });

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
    });

    it("should throw 403 when user account is inactive", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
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
    });

    it("should create OTP with SESSION_EXPIRED purpose when trusted session has expired", async () => {
        const pastDate = new Date(Date.now() - 60 * 60 * 1000);

        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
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
    });

    it("should throw 500 when MailService.sendOtpEmail fails", async () => {
        const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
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

        consoleErrorSpy.mockRestore();
    });
});