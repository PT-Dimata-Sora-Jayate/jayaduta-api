import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/config/prisma";
import { createValidRegisterPayload } from "../helpers/payload-helper";

jest.mock("../../src/config/prisma", () => ({
    prisma: {
        user: {
            findFirst: jest.fn(),
            findMany: jest.fn(),
            create: jest.fn()
        }
    }
}));

describe("POST /api/v1/auth/register - Happy Path", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should return 201 Created with citizen data when payload is valid", async () => {
        const payload = createValidRegisterPayload();
        const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
        (prisma.user.create as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
            role: "MASYARAKAT",
            fullName: payload.full_name,
            phoneNumber: payload.phone_number,
            email: payload.email,
            username: payload.username,
            isActive: true,
            createdAt: mockCreatedAt
        });

        const res = await request(app)
            .post("/api/v1/auth/register")
            .send(payload);

        expect(res.status).toBe(201);
        expect(res.body.message).toBe("Registrasi berhasil. Silahkan masuk menggunakan NIK atau Email anda");
        expect(res.body.data).toMatchObject({
            role: "MASYARAKAT",
            nik: payload.nik,
            full_name: payload.full_name,
            kk_number: payload.kk_number,
            phone_number: payload.phone_number,
            email: payload.email,
            username: payload.username,
            is_active: true
        });
        expect(res.body.data.created_at).toBeDefined();
        expect(res.body.data.password).toBeUndefined();
        expect(res.body.data.password_hash).toBeUndefined();
    });
});