import crypto from "crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { OtpPurpose } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { encryptText } from "../../../src/util/crypto-helper";

jest.mock("../../../src/config/prisma", () => ({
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

function createOtpTempToken(userId: string, purpose: string | undefined = "LOGIN_OTP"): string {
    const secret = process.env.JWT_OTP_SECRET || process.env.JWT_ACCESS_SECRET || "fallback_access_secret";
    return jwt.sign({ userId, role: "MASYARAKAT", ...(purpose ? { purpose } : {}) }, secret, {
        expiresIn: "5m"
    });
}

describe("POST /api/v1/auth/verify-otp", () => {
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

    it("should return 200 with access_token, refresh_token, and user on valid OTP", async () => {
        const token = createOtpTempToken(userId, "LOGIN_OTP");

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-1",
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
            isActive: true
        });

        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});
        (prisma.userSession.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.userSession.create as jest.Mock).mockResolvedValue({});

        const res = await request(app)
            .post("/api/v1/auth/verify-otp")
            .set("Authorization", `Bearer ${token}`)
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({ otp_code: validOtp });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Verifikasi OTP berhasil, login berhasil");
        expect(res.body.data.access_token).toBeDefined();
        expect(res.body.data.refresh_token).toBeDefined();
        expect(res.body.data.user).toMatchObject({
            id: userId,
            role: "MASYARAKAT",
            nik: plainNik,
            full_name: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma"
        });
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
    });

    it("should return 400 when otp_code format is invalid", async () => {
        const token = createOtpTempToken(userId, "LOGIN_OTP");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            fullName: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            isActive: true
        });

        const res = await request(app)
            .post("/api/v1/auth/verify-otp")
            .set("Authorization", `Bearer ${token}`)
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({ otp_code: "123" });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBeDefined();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it("should return 400 when otp_code is incorrect and record failed audit log", async () => {
        const token = createOtpTempToken(userId, "LOGIN_OTP");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            fullName: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            isActive: true
        });

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-1",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });
        (prisma.otpVerification.update as jest.Mock).mockResolvedValue({});

        const res = await request(app)
            .post("/api/v1/auth/verify-otp")
            .set("Authorization", `Bearer ${token}`)
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({ otp_code: "999999" });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBe("Kode yang anda masukkan salah, pastikan kode sudah benar");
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

    it("should return 400 with ANOMALI audit log when OTP attempts have reached the limit", async () => {
        const token = createOtpTempToken(userId, "LOGIN_OTP");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            nikEncrypted: encryptText(plainNik),
            fullName: "I Wayan Sudarma",
            email: "wayansudarma@gmail.com",
            username: "wayansudarma",
            isActive: true
        });

        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-1",
            userId,
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            otpHash: sha256Hex(validOtp),
            attemptCount: 5,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
            verifiedAt: null
        });

        const res = await request(app)
            .post("/api/v1/auth/verify-otp")
            .set("Authorization", `Bearer ${token}`)
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({ otp_code: validOtp });

        expect(res.status).toBe(400);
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

    it("should return 401 when Authorization token is missing or purpose is invalid", async () => {
        const resNoToken = await request(app)
            .post("/api/v1/auth/verify-otp")
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({ otp_code: validOtp });

        expect(resNoToken.status).toBe(401);
        expect(resNoToken.body.errors).toBe(
            "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang"
        );

        const invalidPurposeToken = createOtpTempToken(userId, "OTHER_PURPOSE");
        const resWrongPurpose = await request(app)
            .post("/api/v1/auth/verify-otp")
            .set("Authorization", `Bearer ${invalidPurposeToken}`)
            .set("X-Device-Fingerprint", "device-fp-001")
            .send({ otp_code: validOtp });

        expect(resWrongPurpose.status).toBe(401);
        expect(resWrongPurpose.body.errors).toBe(
            "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang"
        );
    });
});