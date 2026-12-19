import { createHash } from "crypto";
import { ApplicationStatus } from "@prisma/client";
import { prisma } from "../../../../src/config/prisma";
import { VillageOperatorService } from "../../../../src/service/village-operator-service";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        application: {
            count: jest.fn(),
            findMany: jest.fn()
        }
    }
}));

jest.mock("../../../../src/util/crypto-helper", () => ({
    decryptText: jest.fn((value: string) => value.replace(/^enc:/, ""))
}));

describe("VillageOperatorService.getApplicationsQueue", () => {
    const mockOperatorId = "11111111-1111-4111-8111-111111111111";
    const mockVillageId = "22222222-2222-4222-8222-222222222222";
    const mockServiceId = "66666666-6666-4666-8666-666666666661";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should return paginated queue items with mapped status labels and decrypted NIK", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockOperatorId,
            villageId: mockVillageId,
            assignedVillages: []
        });
        (prisma.application.count as jest.Mock).mockResolvedValue(27);
        (prisma.application.findMany as jest.Mock).mockResolvedValue([
            {
                id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
                applicantName: "Nerissa Ravencroft",
                applicantNikEncrypted: "enc:5014058390190009",
                createdAt: new Date("2026-10-10T03:00:00.000Z"),
                status: ApplicationStatus.DIPROSES_DUKCAPIL,
                service: { name: "Akta Kelahiran" }
            },
            {
                id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
                applicantName: "Bagus Arya",
                applicantNikEncrypted: "enc:5014099190190009",
                createdAt: new Date("2026-10-10T05:30:00.000Z"),
                status: ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN,
                service: { name: "Kartu Keluarga" }
            }
        ]);

        const result = await VillageOperatorService.getApplicationsQueue(mockOperatorId, {
            page: 1,
            size: 15
        });

        expect(prisma.application.count).toHaveBeenCalledWith({
            where: expect.objectContaining({
                villageId: { in: [mockVillageId] }
            })
        });
        expect(prisma.application.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                orderBy: { createdAt: "desc" },
                skip: 0,
                take: 15
            })
        );
        expect(result).toEqual({
            data: {
                total_queue: 27,
                items: [
                    {
                        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
                        applicant_name: "Nerissa Ravencroft",
                        nik: "5014058390190009",
                        service_name: "Akta Kelahiran",
                        submitted_date: "2026-10-10",
                        status: "Diproses Dukcapil"
                    },
                    {
                        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
                        applicant_name: "Bagus Arya",
                        nik: "5014099190190009",
                        service_name: "Kartu Keluarga",
                        submitted_date: "2026-10-10",
                        status: "Diproses Dukcapil (Usulan Perbaikan)"
                    }
                ]
            },
            paging: {
                current_page: 1,
                total_page: 2,
                size: 15,
                total_data: 27
            }
        });
    });

    it("should apply serviceId, submissionDate range on createdAt, and search filters", async () => {
        const searchNik = "5014058390190009";
        const expectedHash = createHash("sha256").update(searchNik).digest("hex");

        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockOperatorId,
            villageId: null,
            assignedVillages: [{ villageId: mockVillageId }]
        });
        (prisma.application.count as jest.Mock).mockResolvedValue(1);
        (prisma.application.findMany as jest.Mock).mockResolvedValue([]);

        const result = await VillageOperatorService.getApplicationsQueue(mockOperatorId, {
            search: searchNik,
            serviceId: mockServiceId,
            submissionDate: "2026-10-10",
            page: 2,
            size: 10
        });

        expect(prisma.application.count).toHaveBeenCalledWith({
            where: expect.objectContaining({
                villageId: { in: [mockVillageId] },
                serviceId: mockServiceId,
                createdAt: {
                    gte: new Date("2026-10-10T00:00:00.000Z"),
                    lte: new Date("2026-10-10T23:59:59.999Z")
                },
                OR: [
                    {
                        applicantName: {
                            contains: searchNik,
                            mode: "insensitive"
                        }
                    },
                    {
                        applicantNikHash: expectedHash
                    }
                ]
            })
        });
        expect(prisma.application.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                skip: 10,
                take: 10
            })
        );
        expect(result.paging).toEqual({
            current_page: 2,
            total_page: 1,
            size: 10,
            total_data: 1
        });
    });

    it("should return total_page 0 when no queue items match", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
            id: mockOperatorId,
            villageId: mockVillageId,
            assignedVillages: []
        });
        (prisma.application.count as jest.Mock).mockResolvedValue(0);
        (prisma.application.findMany as jest.Mock).mockResolvedValue([]);

        const result = await VillageOperatorService.getApplicationsQueue(mockOperatorId, {
            page: 1,
            size: 15
        });

        expect(result.data).toEqual({
            total_queue: 0,
            items: []
        });
        expect(result.paging.total_page).toBe(0);
    });

    it("should throw 401 AppError when operator does not exist", async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            VillageOperatorService.getApplicationsQueue(mockOperatorId, {
                page: 1,
                size: 15
            })
        ).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });
        expect(prisma.application.count).not.toHaveBeenCalled();
    });
});