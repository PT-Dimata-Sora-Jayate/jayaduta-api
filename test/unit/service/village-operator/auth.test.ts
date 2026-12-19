import { createHash } from "crypto";
import { prisma } from "../../../../src/config/prisma";
import { VillageOperatorService } from "../../../../src/service/village-operator-service";
import { AuditLogService } from "../../../../src/service/audit-log-service";
import { AUDIT_CATEGORIES } from "../../../../src/util/audit-categories";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        userSession: {
            updateMany: jest.fn()
        }
    }
}));

jest.mock("../../../../src/service/audit-log-service", () => ({
    AuditLogService: {
        record: jest.fn()
    }
}));

describe("VillageOperatorService.logout", () => {
    const mockUserId = "11111111-1111-4111-8111-111111111111";
    const mockSessionId = "22222222-2222-4222-8222-222222222222";
    const mockRefreshToken =
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should revoke active session by sessionId and record audit log", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: mockUserId });
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (AuditLogService.record as jest.Mock).mockResolvedValue(undefined);

        await VillageOperatorService.logout(mockUserId, {
            sessionId: mockSessionId,
            ipAddress: "127.0.0.1",
            userAgent: "Jest Agent"
        });

        expect(prisma.userSession.updateMany).toHaveBeenCalledTimes(1);
        expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
            where: {
                id: mockSessionId,
                userId: mockUserId,
                revokedAt: null
            },
            data: {
                revokedAt: expect.any(Date)
            }
        });
        expect(AuditLogService.record).toHaveBeenCalledWith({
            userId: mockUserId,
            actionCategory: AUDIT_CATEGORIES.AUTH,
            moduleName: "Logout",
            isSuccess: true,
            description: "Berhasil keluar dari sistem",
            ipAddress: "127.0.0.1",
            userAgent: "Jest Agent"
        });
    });

    it("should revoke session using both sessionId and hashed refreshToken when both are provided", async () => {
        const expectedHash = createHash("sha256").update(mockRefreshToken).digest("hex");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: mockUserId });
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (AuditLogService.record as jest.Mock).mockResolvedValue(undefined);

        await VillageOperatorService.logout(mockUserId, {
            sessionId: mockSessionId,
            refreshToken: mockRefreshToken
        });

        expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
            where: {
                id: mockSessionId,
                userId: mockUserId,
                refreshTokenHash: expectedHash,
                revokedAt: null
            },
            data: {
                revokedAt: expect.any(Date)
            }
        });
    });

    it("should revoke session by hashed refreshToken when sessionId is not provided", async () => {
        const expectedHash = createHash("sha256").update(mockRefreshToken).digest("hex");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: mockUserId });
        (prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (AuditLogService.record as jest.Mock).mockResolvedValue(undefined);

        await VillageOperatorService.logout(mockUserId, {
            sessionId: null,
            refreshToken: mockRefreshToken
        });

        expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
            where: {
                userId: mockUserId,
                refreshTokenHash: expectedHash,
                revokedAt: null
            },
            data: {
                revokedAt: expect.any(Date)
            }
        });
    });

    it("should still record audit log when no sessionId or refreshToken is provided", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: mockUserId });
        (AuditLogService.record as jest.Mock).mockResolvedValue(undefined);

        await VillageOperatorService.logout(mockUserId, {});

        expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
        expect(AuditLogService.record).toHaveBeenCalledWith({
            userId: mockUserId,
            actionCategory: AUDIT_CATEGORIES.AUTH,
            moduleName: "Logout",
            isSuccess: true,
            description: "Berhasil keluar dari sistem",
            ipAddress: null,
            userAgent: null
        });
    });

    it("should throw 401 AppError when user does not exist", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            VillageOperatorService.logout(mockUserId, {
                sessionId: mockSessionId
            })
        ).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });
        expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
        expect(AuditLogService.record).not.toHaveBeenCalled();
    });
});