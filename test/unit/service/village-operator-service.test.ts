import { prisma } from "../../../src/config/prisma";
import { VillageOperatorService } from "../../../src/service/village-operator-service";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        application: {
            count: jest.fn()
        },
        service: {
            findMany: jest.fn()
        }
    }
}));

describe("VillageOperatorService.getDashboard", () => {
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