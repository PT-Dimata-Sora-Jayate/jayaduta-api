import request from "supertest";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { MailService } from "../../../src/util/mail-service";

jest.mock("../../../src/config/prisma", () => ({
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

jest.mock("../../../src/util/mail-service", () => ({
    MailService: {
        sendOtpEmail: jest.fn()
    }
}));

describe("POST /api/v1/auth/forgot-password", () => {
    const userId = "11111111-1111-1111-1111-111111111111";
    const otpSessionId = "22222222-2222-2222-2222-222222222222";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should return 200, send OTP to registered email, and record SENSITIF audit log", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            email: "wayansudarma@gmail.com",
            isActive: true
        });
        (prisma.otpVerification.create as jest.Mock).mockResolvedValue({
            id: otpSessionId
        });
        (MailService.sendOtpEmail as jest.Mock).mockResolvedValue(undefined);

        const res = await request(app)
            .post("/api/v1/auth/forgot-password")
            .send({ email: "wayansudarma@gmail.com" });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe(
            "Kode OTP untuk pengaturan ulang kata sandi telah dikirim ke email Anda"
        );
        expect(res.body.data).toEqual({
            otp_session_id: otpSessionId,
            purpose: "RESET PASSWORD",
            channel: "EMAIL",
            email_masked: "waya****@gmail.com",
            expires_in_seconds: 300
        });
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

    it("should return 400 when email format is invalid", async () => {
        const res = await request(app)
            .post("/api/v1/auth/forgot-password")
            .send({ email: "bukan-email-valid" });

        expect(res.status).toBe(400);
        expect(res.body.errors).toEqual({
            email: ["Format email tidak valid"]
        });
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it("should return 404 and record NORMAL audit log with userId=null when email is not registered", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        const res = await request(app)
            .post("/api/v1/auth/forgot-password")
            .send({ email: "tidakada@gmail.com" });

        expect(res.status).toBe(404);
        expect(res.body.errors).toBe("Email tidak terdaftar dalam sistem");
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
});