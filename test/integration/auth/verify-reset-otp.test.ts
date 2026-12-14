import crypto from "crypto";
import request from "supertest";
import { OtpPurpose } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        otpVerification: {
            findFirst: jest.fn(),
            update: jest.fn()
        }
    }
}));

function sha256Hex(value: string): string {
    return crypto.createHash("sha256").update(value).digest("hex");
}

describe("POST /api/v1/auth/verify-reset-otp", () => {
    const otpSessionId = "22222222-2222-4222-8222-222222222222";
    const userId = "11111111-1111-1111-1111-111111111111";
    const validOtp = "482910";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should return 200 with reset_token and expires_in_seconds on valid OTP", async () => {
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

        const res = await request(app)
            .post("/api/v1/auth/verify-reset-otp")
            .send({
                otp_session_id: otpSessionId,
                otp_code: validOtp
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe(
            "Kode OTP berhasil diverifikasi. Silahkan masukkan kata sandi baru Anda"
        );
        expect(res.body.data).toEqual({
            reset_token: expect.any(String),
            expires_in_seconds: 600
        });
        expect(res.body.data.reset_token.length).toBeGreaterThan(0);
    });

    it("should return 400 when request body fails validation", async () => {
        const res = await request(app)
            .post("/api/v1/auth/verify-reset-otp")
            .send({
                otp_session_id: "bukan-uuid",
                otp_code: "123"
            });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBeDefined();
    });

    it("should return 400 when OTP is expired", async () => {
        (prisma.otpVerification.findFirst as jest.Mock).mockResolvedValue({
            id: otpSessionId,
            userId,
            purpose: OtpPurpose.RESET_PASSWORD,
            otpHash: sha256Hex(validOtp),
            attemptCount: 0,
            expiresAt: new Date(Date.now() - 10 * 1000),
            verifiedAt: null
        });

        const res = await request(app)
            .post("/api/v1/auth/verify-reset-otp")
            .send({
                otp_session_id: otpSessionId,
                otp_code: validOtp
            });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBe("Kode OTP telah kedaluwarsa");
    });

    it("should return 400 when OTP is incorrect", async () => {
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

        const res = await request(app)
            .post("/api/v1/auth/verify-reset-otp")
            .send({
                otp_session_id: otpSessionId,
                otp_code: "999999"
            });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBe("Kode yang anda masukkan salah, pastikan kode sudah benar");
    });
});