import request from "supertest";
import bcrypt from "bcrypt";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { encryptText } from "../../../src/util/crypto-helper";
import { MailService } from "../../../src/util/mail-service";

jest.mock("../../../src/config/prisma", () => ({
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

jest.mock("../../../src/util/mail-service", () => ({
    MailService: {
        sendOtpEmail: jest.fn()
    }
}));

const plainNik = "5102933980000271";
const testUserId = "11111111-1111-1111-1111-111111111111";

// POST /api/v1/auth/login
describe("Happy Path & Alur OTP", () => {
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

    it("should return 200 with requires_otp=false and tokens when device session is trusted and active", async () => {
        const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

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
            expiresAt: futureDate
        });

        (prisma.userSession.update as jest.Mock).mockResolvedValue({});

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "trusted-device-123")
            .send({
                identifier: plainNik,
                password: plainPassword
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Login berhasil");
        expect(res.body.data.requires_otp).toBe(false);
        expect(res.body.data.access_token).toBeDefined();
        expect(res.body.data.refresh_token).toBeDefined();
        expect(res.body.data.user).toMatchObject({
            id: testUserId,
            role: "MASYARAKAT",
            nik: plainNik,
            full_name: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma"
        });
        expect(prisma.otpVerification.create).not.toHaveBeenCalled();
        expect(MailService.sendOtpEmail).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: testUserId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: true
                })
            })
        );
    });

    it("should return 200 with requires_otp=true and send OTP email for new/untrusted device", async () => {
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
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "new-device-999")
            .send({
                identifier: "WAYANSUDARMA@GMAIL.COM",
                password: plainPassword
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Kode OTP telah dikirim melalui Email");
        expect(res.body.data).toMatchObject({
            requires_otp: true,
            otp_channel: "EMAIL",
            expires_in_seconds: expect.any(Number),
            temp_token: expect.any(String)
        });
        expect(res.body.data.masked_email).toContain("@gmail.com");
        expect(prisma.user.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    role: "MASYARAKAT",
                    email: "wayansudarma@gmail.com"
                }
            })
        );
        expect(prisma.otpVerification.create).toHaveBeenCalledTimes(1);
        expect(MailService.sendOtpEmail).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
        expect(prisma.auditLog.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: testUserId,
                    actionCategory: "Autentikasi & Sesi",
                    riskLevel: "NORMAL",
                    isSuccess: true
                })
            })
        );
    });
});

describe("Autentikasi Gagal (400, 401 & 403)", () => {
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

    it("should return 400 when identifier is invalid or X-Device-Fingerprint header is missing", async () => {
        const res = await request(app)
            .post("/api/v1/auth/login")
            .send({
                identifier: "invalid-identifier",
                password: plainPassword
            });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBeDefined();
        expect(prisma.user.findFirst).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it("should return 401 with userId=null and riskLevel=NORMAL when user is not found", async () => {
        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({
                identifier: plainNik,
                password: plainPassword
            });

        expect(res.status).toBe(401);
        expect(res.body.errors).toBe("NIK/Email atau kata sandi salah");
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

    it("should return 401 with riskLevel=NORMAL when password does not match within threshold", async () => {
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

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({
                identifier: plainNik,
                password: "wrong-password"
            });

        expect(res.status).toBe(401);
        expect(res.body.errors).toBe("NIK/Email atau kata sandi salah");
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

    it("should return 401 with riskLevel=ANOMALI when consecutive wrong passwords exceed 5 attempts", async () => {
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

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({
                identifier: plainNik,
                password: "wrong-password"
            });

        expect(res.status).toBe(401);
        expect(res.body.errors).toBe("NIK/Email atau kata sandi salah");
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

    it("should return 403 when user account is inactive and record SENSITIF audit log", async () => {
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

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({
                identifier: plainNik,
                password: plainPassword
            });

        expect(res.status).toBe(403);
        expect(res.body.errors).toBe("Akun Anda dinonaktifkan, silakan hubungi administrator");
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

    it("should return 200 with requires_otp=true when existing trusted session is expired", async () => {
        const expiredDate = new Date(Date.now() - 10 * 60 * 1000);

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
            expiresAt: expiredDate
        });

        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "device-expired-001")
            .send({
                identifier: plainNik,
                password: plainPassword
            });

        expect(res.status).toBe(200);
        expect(res.body.data.requires_otp).toBe(true);
        expect(res.body.data.otp_channel).toBe("EMAIL");
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    });

    it("should return 500 when sending OTP email fails and record failed audit log", async () => {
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
        (MailService.sendOtpEmail as jest.Mock).mockRejectedValue(new Error("Mail server down"));

        const res = await request(app)
            .post("/api/v1/auth/login")
            .set("X-Device-Fingerprint", "new-device-001")
            .send({
                identifier: plainNik,
                password: plainPassword
            });

        expect(res.status).toBe(500);
        expect(res.body.errors).toBe("Gagal mengirim kode OTP melalui email, silakan coba lagi");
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