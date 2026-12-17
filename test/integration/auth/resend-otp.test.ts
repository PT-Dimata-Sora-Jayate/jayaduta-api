import jwt from "jsonwebtoken";
import request from "supertest";
import { OtpPurpose } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { MailService } from "../../../src/util/mail-service";

jest.mock("../../../src/config/prisma", () => ({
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

jest.mock("../../../src/util/mail-service", () => ({
    MailService: {
        sendOtpEmail: jest.fn()
    }
}));

function createOtpTempToken(userId: string, purpose: string | undefined = "LOGIN_OTP"): string {
    const secret = process.env.JWT_ACCESS_SECRET || "fallback_access_secret";
    return jwt.sign({ userId, role: "MASYARAKAT", ...(purpose ? { purpose } : {}) }, secret, {
        expiresIn: "5m"
    });
}

describe("POST /api/v1/auth/resend-otp", () => {
    const userId = "11111111-1111-1111-1111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should return 200 and resend OTP via EMAIL when cooldown is satisfied", async () => {
        const token = createOtpTempToken(userId, "LOGIN_OTP");

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({});
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const res = await request(app)
            .post("/api/v1/auth/resend-otp")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Kode OTP baru telah dikirim ulang melalui Email");
        expect(res.body.data).toEqual({
            otp_channel: "EMAIL",
            masked_email: expect.stringContaining("@gmail.com"),
            expires_in_seconds: 300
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

    it("should return 429 when resend is requested within 60 seconds cooldown", async () => {
        const token = createOtpTempToken(userId, "LOGIN_OTP");
        const tenSecondsAgo = new Date(Date.now() - 10 * 1000);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: "otp-1",
            purpose: OtpPurpose.LOGIN_NEW_DEVICE,
            createdAt: tenSecondsAgo
        });

        const res = await request(app)
            .post("/api/v1/auth/resend-otp")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(429);
        expect(res.body.errors).toBe("Mohon tunggu 60 detik sebelum meminta kirim ulang kode OTP");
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

    it("should return 401 when Authorization token is missing or purpose is not LOGIN_OTP", async () => {
        const resNoToken = await request(app).post("/api/v1/auth/resend-otp");

        expect(resNoToken.status).toBe(401);
        expect(resNoToken.body.errors).toBe(
            "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang"
        );

        const invalidPurposeToken = createOtpTempToken(userId, "OTHER_PURPOSE");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            email: "wayansudarma@gmail.com",
            isActive: true
        });

        const resWrongPurpose = await request(app)
            .post("/api/v1/auth/resend-otp")
            .set("Authorization", `Bearer ${invalidPurposeToken}`);

        expect(resWrongPurpose.status).toBe(401);
        expect(resWrongPurpose.body.errors).toBe(
            "Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang"
        );
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
});