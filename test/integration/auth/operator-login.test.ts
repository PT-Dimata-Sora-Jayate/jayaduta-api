import bcrypt from "bcrypt";
import request from "supertest";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        userSession: {
            updateMany: jest.fn(),
            create: jest.fn()
        },
        auditLog: {
            create: jest.fn()
        },
        $transaction: jest.fn()
    }
}));

describe("POST /api/v1/auth/operator/login", () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "33333333-3333-4333-8333-333333333333";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
        (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
            if (typeof callback === "function") {
                return callback({
                    userSession: prisma.userSession
                });
            }
            return Promise.all(callback);
        });
    });

    it("should return 200 with access_token, refresh_token, idle_timeout_seconds 900, and user data", async () => {
        const passwordHash = await bcrypt.hash("iamgoat", 10);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "OPERATOR_DESA",
            username: "lionelmessi",
            fullName: "Lionel Messi",
            email: "lionelmessi@gmail.com",
            passwordHash,
            isActive: true,
            workUnit: "Pemerintah Desa Delod Peken",
            assignedVillages: [
                {
                    village: {
                        id: "44444444-4444-4444-8444-444444444444",
                        name: "Delod Peken"
                    }
                }
            ]
        });
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
        (prisma.userSession.create as jest.Mock).mockResolvedValue({ id: sessionId });

        const res = await request(app)
            .post("/api/v1/auth/operator/login")
            .set("x-device-fingerprint", "test-device-fp")
            .send({
                username: "lionelmessi",
                password: "iamgoat"
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Login berhasil");
        expect(res.body.data).toEqual({
            access_token: expect.any(String),
            refresh_token: expect.any(String),
            idle_timeout_seconds: 900,
            user: {
                id: userId,
                role: "OPERATOR DESA",
                username: "lionelmessi",
                full_name: "Lionel Messi",
                email: "lionelmessi@gmail.com",
                unit_kerja: "Pemerintah Desa Delod Peken",
                assigned_villages: [
                    {
                        id: "44444444-4444-4444-8444-444444444444",
                        name: "Delod Peken"
                    }
                ]
            }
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

    it("should return 400 when username or password is missing", async () => {
        const res = await request(app)
            .post("/api/v1/auth/operator/login")
            .send({
                username: "",
                password: ""
            });

        expect(res.status).toBe(400);
        expect(res.body.errors).toBeDefined();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it("should return 401 and record failed audit log when credentials are invalid", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        const res = await request(app)
            .post("/api/v1/auth/operator/login")
            .send({
                username: "lionelmessi",
                password: "wrongpassword"
            });

        expect(res.status).toBe(401);
        expect(res.body.errors).toBe("Nama pengguna atau kata sandi salah");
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

    it("should return 401 and record SENSITIF audit log when password is wrong for existing operator", async () => {
        const passwordHash = await bcrypt.hash("iamgoat", 10);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "OPERATOR_DESA",
            username: "lionelmessi",
            fullName: "Lionel Messi",
            email: "lionelmessi@gmail.com",
            passwordHash,
            isActive: true,
            workUnit: "Pemerintah Desa Delod Peken",
            assignedVillages: []
        });

        const res = await request(app)
            .post("/api/v1/auth/operator/login")
            .send({
                username: "lionelmessi",
                password: "wrongpassword"
            });

        expect(res.status).toBe(401);
        expect(res.body.errors).toBe("Nama pengguna atau kata sandi salah");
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

    it("should return 403 and record SENSITIF audit log when operator account is inactive", async () => {
        const passwordHash = await bcrypt.hash("iamgoat", 10);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "OPERATOR_DUKCAPIL",
            username: "lionelmessi",
            fullName: "Lionel Messi",
            email: "lionelmessi@gmail.com",
            passwordHash,
            isActive: false,
            workUnit: "Dukcapil",
            assignedVillages: []
        });

        const res = await request(app)
            .post("/api/v1/auth/operator/login")
            .send({
                username: "lionelmessi",
                password: "iamgoat"
            });

        expect(res.status).toBe(403);
        expect(res.body.errors).toBe("Akun Anda dinonaktifkan, silakan hubungi administrator");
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