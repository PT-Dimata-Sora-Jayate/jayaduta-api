import bcrypt from "bcrypt";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { AppError } from "../../../../src/util/app-error";

jest.mock("../../../../src/config/prisma", () => ({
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

describe("Operator Login Service - Happy Path & Single Session", () => {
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

    it("should revoke previous sessions, create new session, return tokens & operator profile, and record NORMAL audit log", async () => {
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
                        id: 1,
                        name: "Delod Peken"
                    }
                }
            ]
        });
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (prisma.userSession.create as jest.Mock).mockResolvedValue({ id: sessionId });

        const result = await AuthService.operatorLogin({
            username: "  lionelmessi  ",
            password: "iamgoat",
            deviceFingerprint: "fp-123",
            deviceInfo: "Mozilla/5.0",
            ipAddress: "127.0.0.1"
        });

        expect(prisma.user.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { username: "lionelmessi" }
            })
        );
        expect(prisma.userSession.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    userId,
                    revokedAt: null
                },
                data: expect.objectContaining({
                    revokedAt: expect.any(Date)
                })
            })
        );
        expect(prisma.userSession.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId,
                    deviceFingerprint: "fp-123",
                    deviceInfo: "Mozilla/5.0",
                    ipAddress: "127.0.0.1",
                    refreshTokenHash: expect.any(String),
                    isDeviceTrusted: true,
                    expiresAt: expect.any(Date)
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

        expect(result).toEqual({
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
                        id: 1,
                        name: "Delod Peken"
                    }
                ]
            }
        });
    });
});

describe("Operator Login Service - Error Handling (401 & 403)", () => {
    const userId = "11111111-1111-4111-8111-111111111111";

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    });

    it("should throw 401 when user is not found, role is not operator, or password is wrong", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            AuthService.operatorLogin({
                username: "unknown",
                password: "iamgoat",
                deviceFingerprint: "fp-123",
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Nama pengguna atau kata sandi salah",
            statusCode: 401
        });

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

        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});

        const passwordHash = await bcrypt.hash("iamgoat", 10);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "MASYARAKAT",
            username: "warga1",
            fullName: "Warga Satu",
            email: "warga1@gmail.com",
            passwordHash,
            isActive: true,
            workUnit: null,
            assignedVillages: []
        });

        await expect(
            AuthService.operatorLogin({
                username: "warga1",
                password: "iamgoat",
                deviceFingerprint: "fp-123",
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Nama pengguna atau kata sandi salah",
            statusCode: 401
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

        jest.clearAllMocks();
        (prisma.auditLog.create as jest.Mock).mockResolvedValue({});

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

        await expect(
            AuthService.operatorLogin({
                username: "lionelmessi",
                password: "wrongpassword",
                deviceFingerprint: "fp-123",
                deviceInfo: null,
                ipAddress: null
            })
        ).rejects.toMatchObject<Partial<AppError>>({
            message: "Nama pengguna atau kata sandi salah",
            statusCode: 401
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

    it("should throw 403 and record SENSITIF audit log when operator account is inactive", async () => {
        const passwordHash = await bcrypt.hash("iamgoat", 10);

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: userId,
            role: "ADMIN_SISTEM",
            username: "admin1",
            fullName: "Admin Sistem",
            email: "admin1@gmail.com",
            passwordHash,
            isActive: false,
            workUnit: "Dinas Komunikasi dan Informatika",
            assignedVillages: []
        });

        await expect(
            AuthService.operatorLogin({
                username: "admin1",
                password: "iamgoat",
                deviceFingerprint: "fp-123",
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

describe("Operator Login Service - Lowercase Username & Single Session Enforcement", () => {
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

    it("should lowercase username and revoke all previous active sessions when logging in from another device/browser", async () => {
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
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (prisma.userSession.create as jest.Mock).mockResolvedValue({ id: sessionId });

        await AuthService.operatorLogin({
            username: "  LIONELMESSI  ",
            password: "iamgoat",
            deviceFingerprint: "new-device-browser-fp",
            deviceInfo: "Chrome on Windows",
            ipAddress: "127.0.0.2"
        });

        expect(prisma.user.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { username: "lionelmessi" }
            })
        );
        expect(prisma.userSession.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    userId,
                    revokedAt: null
                },
                data: expect.objectContaining({
                    revokedAt: expect.any(Date)
                })
            })
        );
        expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    });
});