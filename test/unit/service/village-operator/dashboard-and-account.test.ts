import { prisma } from "../../../../src/config/prisma";
import { VillageOperatorService } from "../../../../src/service/village-operator-service";
import {decryptText} from "../../../../src/util/crypto-helper";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        application: {
            count: jest.fn()
        },
        service: {
            findMany: jest.fn()
        },
        notificationPreference: {
            findMany: jest.fn()
        }
    }
}));

jest.mock("../../../../src/util/crypto-helper", () => ({
    decryptText: jest.fn()
}));

describe("getDashboard", () => {
    const mockUserId = "11111111-1111-4111-8111-111111111111";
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
    const mockUserId = "11111111-1111-4111-8111-111111111111";
    const mockVillageId1 = "22222222-2222-4222-8222-222222222222";
    const mockVillageId2 = "33333333-3333-4333-8333-333333333333";
    const mockServiceId = "44444444-4444-4444-8444-444444444444";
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