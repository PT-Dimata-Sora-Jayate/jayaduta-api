import fs from "fs";
import { prisma } from "../../../../src/config/prisma";
import { VillageOperatorService } from "../../../../src/service/village-operator-service";
import { AuditLogService } from "../../../../src/service/audit-log-service";
import { AUDIT_CATEGORIES } from "../../../../src/util/audit-categories";
import {decryptText} from "../../../../src/util/crypto-helper";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn(),
            findFirst: jest.fn(),
            update: jest.fn()
        },
        application: {
            count: jest.fn()
        },
        service: {
            findMany: jest.fn()
        },
        notificationPreference: {
            findFirst: jest.fn(),
            findMany: jest.fn()
        },
        userNotificationPreference: {
            upsert: jest.fn()
        }
    }
}));

jest.mock("../../../../src/util/crypto-helper", () => ({
    decryptText: jest.fn()
}));

jest.mock("../../../../src/service/audit-log-service", () => ({
    AuditLogService: {
        record: jest.fn()
    }
}));

jest.mock("fs", () => ({
    ...jest.requireActual("fs"),
    existsSync: jest.fn(),
    unlink: jest.fn()
}));

const mockUserId = "11111111-1111-4111-8111-111111111111";

describe("getDashboard", () => {
    const mockVillageId = "22222222-2222-4222-8222-222222222222";
    const mockServiceId = "33333333-3333-4333-8333-333333333333";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should return a statistical summary and a list of active services", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId,
            villageId: mockVillageId,
            assignedVillages: [{ villageId: mockVillageId }]
        });

        (prisma.application.count as jest.Mock)
            .mockResolvedValueOnce(48) // total_applications
            .mockResolvedValueOnce(8)  // new_applications_today
            .mockResolvedValueOnce(3)  // need_revision_count
            .mockResolvedValueOnce(17) // completed_documents_count
            .mockResolvedValueOnce(8); // ready_to_print_count

        (prisma.service.findMany as jest.Mock).mockResolvedValue([
            {
                id: mockServiceId,
                code: "KK-001",
                name: "Kartu Keluarga",
                category: "Dokumen Keluarga",
                description: "Layanan pengurusan dan pembaruan data Kartu Keluarga."
            }
        ]);

        const result = await VillageOperatorService.getDashboard(mockUserId);

        expect(result).toEqual({
            summary: {
                total_applications: 48,
                new_applications_today: 8,
                need_revision_count: 3,
                completed_documents_count: 17,
                ready_to_print_count: 8
            },
            active_services_count: 1,
            services: [
                {
                    id: mockServiceId,
                    code: "KK-001",
                    name: "Kartu Keluarga",
                    category: "Dokumen Keluarga",
                    description: "Layanan pengurusan dan pembaruan data Kartu Keluarga."
                }
            ]
        });

        expect(prisma.service.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    isActive: true,
                    parentId: null
                }
            })
        );
    });

    it("should still run when the user is not found or has no villageId (fallback to submittedByOpdesId)", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.application.count as jest.Mock).mockResolvedValue(0);
        (prisma.service.findMany as jest.Mock).mockResolvedValue([]);

        const result = await VillageOperatorService.getDashboard(mockUserId);

        expect(result.summary).toEqual({
            total_applications: 0,
            new_applications_today: 0,
            need_revision_count: 0,
            completed_documents_count: 0,
            ready_to_print_count: 0
        });
        expect(result.active_services_count).toBe(0);
        expect(result.services).toEqual([]);
        expect(prisma.application.count).toHaveBeenCalledTimes(5);
    });

    it("should forward the error if a database query fails", async () => {
        (prisma.user.findUnique as jest.Mock).mockRejectedValue(
            new Error("DB connection failed")
        );

        await expect(VillageOperatorService.getDashboard(mockUserId)).rejects.toThrow(
            "DB connection failed"
        );
    });
});

describe("getAccountSettings", () => {
    const mockPrefId1 = "55555555-5555-4555-8555-555555555551";
    const mockPrefId2 = "55555555-5555-4555-8555-555555555552";
    const mockLogId = "66666666-6666-4666-8666-666666666661";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should return decrypted NIK, merged notification preferences, and activity logs", async () => {
        const logDate = new Date("2026-11-11T09:45:00+08:00");
        (decryptText as jest.Mock).mockReturnValue("5104052507000001");

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId,
            fullName: "I Made Gunawan",
            nikEncrypted: "iv:tag:cipher",
            email: "gunawanmade@gmail.com",
            phoneNumber: "0812 3456 7890",
            avatarUrl: "https://example.com/avatars/10.jpg",
            village: { name: "Desa Delod Peken" },
            assignedVillages: [
                { village: { name: "Desa Delod Peken" } },
                { village: { name: "Desa Kediri" } }
            ],
            userNotificationPreferences: [
                { preferenceId: mockPrefId2, isEnabled: false }
            ],
            auditLogs: [
                {
                    id: mockLogId,
                    createdAt: logDate,
                    actionCategory: "Autentikasi & Sesi",
                    description: "Berhasil Masuk Ke Sistem"
                }
            ]
        });

        (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([
            {
                id: mockPrefId1,
                code: "NEW_APPLICATION",
                title: "Notifikasi pengajuan layanan baru",
                defaultEnabled: true
            },
            {
                id: mockPrefId2,
                code: "DOCUMENT_VALIDATION_RESULT",
                title: "Notifikasi hasil validasi dokumen",
                defaultEnabled: true
            }
        ]);

        const result = await VillageOperatorService.getAccountSettings(mockUserId);

        expect(decryptText).toHaveBeenCalledWith("iv:tag:cipher");
        expect(result).toEqual({
            profile: {
                id: mockUserId,
                full_name: "I Made Gunawan",
                role: "Operator Desa",
                nik: "5104052507000001",
                email: "gunawanmade@gmail.com",
                phone_number: "0812 3456 7890",
                assigned_area: "Desa Delod Peken, Desa Kediri",
                avatar_url: "https://example.com/avatars/10.jpg"
            },
            notification_preferences: [
                {
                    preference_id: mockPrefId1,
                    code: "NEW_APPLICATION",
                    title: "Notifikasi pengajuan layanan baru",
                    is_enabled: true
                },
                {
                    preference_id: mockPrefId2,
                    code: "DOCUMENT_VALIDATION_RESULT",
                    title: "Notifikasi hasil validasi dokumen",
                    is_enabled: false
                }
            ],
            activity_logs: [
                {
                    id: mockLogId,
                    logged_at: logDate,
                    activity: "Autentikasi & Sesi",
                    description: "Berhasil Masuk Ke Sistem"
                }
            ]
        });
    });

    it("should return null assigned_area when operator has no assigned village", async () => {
        (decryptText as jest.Mock).mockReturnValue("5104052507000001");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId,
            fullName: "I Made Gunawan",
            nikEncrypted: "iv:tag:cipher",
            email: "gunawanmade@gmail.com",
            phoneNumber: "0812 3456 7890",
            avatarUrl: null,
            village: null,
            assignedVillages: [],
            userNotificationPreferences: [],
            auditLogs: []
        });
        (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);

        const result = await VillageOperatorService.getAccountSettings(mockUserId);

        expect(result.profile.assigned_area).toBeNull();
        expect(result.profile.avatar_url).toBeNull();
        expect(result.notification_preferences).toEqual([]);
        expect(result.activity_logs).toEqual([]);
    });

    it("should throw 401 AppError when user does not exist", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(VillageOperatorService.getAccountSettings(mockUserId)).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });
    });
});

describe("updateAccountProfile", () => {
    const mockOtherUserId = "77777777-7777-4777-8777-777777777771";

    beforeEach(() => {
        jest.clearAllMocks()
        jest.mocked(fs.existsSync).mockReturnValue(false)
    });

    it("should update profile, replace old avatar file, and record audit log", async () => {
        (decryptText as jest.Mock).mockReturnValue("5104052507000001");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId,
            email: "old@example.com",
            phoneNumber: "081111111111",
            avatarUrl: "/uploads/avatars/old-avatar.jpg"
        });
        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.user.update as jest.Mock).mockResolvedValue({
            id: mockUserId,
            fullName: "I Made Gunawan",
            nikEncrypted: "iv:tag:cipher",
            email: "gunawanmade@gmail.com",
            phoneNumber: "0812 3456 7890",
            avatarUrl: "/uploads/avatars/new-avatar.png",
            village: { name: "Desa Delod Peken" },
            assignedVillages: []
        });
        (fs.existsSync as jest.Mock).mockReturnValue(true);
        jest.mocked(fs.unlink).mockImplementation(((_p: fs.PathLike, cb?: fs.NoParamCallback) => {
            if (cb) cb(null)
        }) as typeof fs.unlink);
        (AuditLogService.record as jest.Mock).mockResolvedValue(undefined);

        const result = await VillageOperatorService.updateAccountProfile(mockUserId, {
            email: "  GunawanMade@Gmail.com ",
            phoneNumber: " 0812 3456 7890 ",
            avatarFile: {
                filename: "new-avatar.png",
                path: "/tmp/new-avatar.png"
            },
            ipAddress: "127.0.0.1",
            userAgent: "Jest Agent"
        });

        expect(prisma.user.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: mockUserId },
                data: {
                    email: "gunawanmade@gmail.com",
                    phoneNumber: "0812 3456 7890",
                    avatarUrl: "/uploads/avatars/new-avatar.png"
                }
            })
        );
        expect(fs.unlink).toHaveBeenCalled();
        expect(AuditLogService.record).toHaveBeenCalledWith({
            userId: mockUserId,
            actionCategory: AUDIT_CATEGORIES.USER_MANAGEMENT,
            moduleName: "Ubah Profil Akun",
            isSuccess: true,
            description: "Memperbarui profil akun Operator Desa",
            ipAddress: "127.0.0.1",
            userAgent: "Jest Agent"
        });
        expect(result).toEqual({
            id: mockUserId,
            full_name: "I Made Gunawan",
            role: "Operator Desa",
            nik: "5104052507000001",
            email: "gunawanmade@gmail.com",
            phone_number: "0812 3456 7890",
            assigned_area: "Desa Delod Peken",
            avatar_url: "/uploads/avatars/new-avatar.png"
        });
    });

    it("should keep existing avatar when no avatar file is uploaded", async () => {
        (decryptText as jest.Mock).mockReturnValue("5104052507000001");
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId,
            email: "old@example.com",
            phoneNumber: "081111111111",
            avatarUrl: "/uploads/avatars/keep-avatar.jpg"
        });
        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.user.update as jest.Mock).mockResolvedValue({
            id: mockUserId,
            fullName: "I Made Gunawan",
            nikEncrypted: "iv:tag:cipher",
            email: "new@example.com",
            phoneNumber: "0812 3456 7890",
            avatarUrl: "/uploads/avatars/keep-avatar.jpg",
            village: null,
            assignedVillages: []
        });

        const result = await VillageOperatorService.updateAccountProfile(mockUserId, {
            email: "new@example.com",
            phoneNumber: "0812 3456 7890",
            avatarFile: null
        });
        jest.mocked(fs.existsSync).mockReturnValue(false);

        expect(result.avatar_url).toBe("/uploads/avatars/keep-avatar.jpg");
        expect(fs.unlink).not.toHaveBeenCalled();
    });

    it("should throw 401 AppError when user does not exist", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            VillageOperatorService.updateAccountProfile(mockUserId, {
                email: "new@example.com",
                phoneNumber: "0812 3456 7890"
            })
        ).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });
    });

    it("should throw 409 AppError when email is already used by another user", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId,
            email: "old@example.com",
            phoneNumber: "081111111111",
            avatarUrl: null
        });
        (prisma.user.findFirst as jest.Mock).mockResolvedValue({
            id: mockOtherUserId
        });

        await expect(
            VillageOperatorService.updateAccountProfile(mockUserId, {
                email: "taken@example.com",
                phoneNumber: "0812 3456 7890"
            })
        ).rejects.toMatchObject({
            message: "Email sudah digunakan oleh akun lain",
            statusCode: 409
        });
        expect(prisma.user.update).not.toHaveBeenCalled();
    });
});

describe("updateNotificationPreference", () => {
    const mockUserId = "11111111-1111-4111-8111-111111111111";
    const mockPreferenceId = "55555555-5555-4555-8555-555555555551";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should upsert user notification preference and record audit log", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId
        });
        (prisma.notificationPreference.findFirst as jest.Mock).mockResolvedValue({
            id: mockPreferenceId,
            code: "NEW_APPLICATION",
            title: "Notifikasi pengajuan layanan baru"
        });
        (prisma.userNotificationPreference.upsert as jest.Mock).mockResolvedValue({
            isEnabled: true
        });
        (AuditLogService.record as jest.Mock).mockResolvedValue(undefined);

        const result = await VillageOperatorService.updateNotificationPreference(mockUserId, {
            preferenceId: mockPreferenceId,
            isEnabled: true,
            ipAddress: "127.0.0.1",
            userAgent: "Jest Agent"
        });

        expect(prisma.userNotificationPreference.upsert).toHaveBeenCalledWith({
            where: {
                userId_preferenceId: {
                    userId: mockUserId,
                    preferenceId: mockPreferenceId
                }
            },
            create: {
                userId: mockUserId,
                preferenceId: mockPreferenceId,
                isEnabled: true
            },
            update: {
                isEnabled: true
            },
            select: {
                isEnabled: true
            }
        });
        expect(AuditLogService.record).toHaveBeenCalledWith({
            userId: mockUserId,
            actionCategory: AUDIT_CATEGORIES.USER_MANAGEMENT,
            moduleName: "Ubah Preferensi Notifikasi",
            isSuccess: true,
            description: "Mengubah preferensi notifikasi NEW_APPLICATION menjadi aktif",
            ipAddress: "127.0.0.1",
            userAgent: "Jest Agent"
        });
        expect(result).toEqual({
            preference_id: mockPreferenceId,
            code: "NEW_APPLICATION",
            title: "Notifikasi pengajuan layanan baru",
            is_enabled: true
        });
    });

    it("should throw 401 AppError when user does not exist", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            VillageOperatorService.updateNotificationPreference(mockUserId, {
                preferenceId: mockPreferenceId,
                isEnabled: false
            })
        ).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });
        expect(prisma.notificationPreference.findFirst).not.toHaveBeenCalled();
    });

    it("should throw 404 AppError when preference is not found or inactive", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockUserId
        });
        (prisma.notificationPreference.findFirst as jest.Mock).mockResolvedValue(null);

        await expect(
            VillageOperatorService.updateNotificationPreference(mockUserId, {
                preferenceId: mockPreferenceId,
                isEnabled: false
            })
        ).rejects.toMatchObject({
            message: "Preferensi notifikasi tidak ditemukan",
            statusCode: 404
        });
        expect(prisma.userNotificationPreference.upsert).not.toHaveBeenCalled();
    });
});