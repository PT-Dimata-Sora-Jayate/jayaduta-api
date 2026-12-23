import { AppError } from "../../../../src/util/app-error";
import { prisma } from "../../../../src/config/prisma";
import { VillageOperatorService } from "../../../../src/service/village-operator-service";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findUnique: jest.fn()
        },
        service: {
            count: jest.fn(),
            findMany: jest.fn()
        },
        $transaction: jest.fn()
    }
}));

describe("getServiceList", () => {
    const mockedPrisma = prisma as unknown as {
        user: { findUnique: jest.Mock };
        service: { count: jest.Mock; findMany: jest.Mock };
        $transaction: jest.Mock;
    };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should throw 401 AppError when user does not exist", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue(null);

        await expect(
            VillageOperatorService.getServiceList("user-not-found", {
                parent_only: true,
                page: 1,
                size: 8
            })
        ).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });

        await expect(
            VillageOperatorService.getServiceList("user-not-found", {
                parent_only: true,
                page: 1,
                size: 8
            })
        ).rejects.toBeInstanceOf(AppError);

        expect(mockedPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("should return active parent services with pagination and has_sub_services flag", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });

        const mockServices = [
            {
                id: "svc-1",
                code: "AK-001",
                name: "Akta Kelahiran",
                description: "Pelayanan Penerbitan Surat Keterangan Kelahiran",
                _count: { children: 2 }
            },
            {
                id: "svc-2",
                code: "KK-001",
                name: "Kartu Keluarga",
                description: "Pelayanan Penerbitan Kartu Keluarga",
                _count: { children: 0 }
            }
        ];

        mockedPrisma.$transaction.mockResolvedValue([10, mockServices]);

        const result = await VillageOperatorService.getServiceList("opdes-1", {
            parent_only: true,
            page: 1,
            size: 8
        });

        expect(mockedPrisma.service.count).toHaveBeenCalledWith({
            where: {
                isActive: true,
                parentId: null
            }
        });

        expect(mockedPrisma.service.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    isActive: true,
                    parentId: null
                },
                skip: 0,
                take: 8
            })
        );

        expect(result).toEqual({
            data: [
                {
                    id: "svc-1",
                    code: "AK-001",
                    name: "Akta Kelahiran",
                    description: "Pelayanan Penerbitan Surat Keterangan Kelahiran",
                    has_sub_services: true
                },
                {
                    id: "svc-2",
                    code: "KK-001",
                    name: "Kartu Keluarga",
                    description: "Pelayanan Penerbitan Kartu Keluarga",
                    has_sub_services: false
                }
            ],
            paging: {
                current_page: 1,
                total_page: 2,
                size: 8,
                total_data: 10
            }
        });
    });

    it("should include child services when parent_only is false", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });
        mockedPrisma.$transaction.mockResolvedValue([1, []]);

        await VillageOperatorService.getServiceList("opdes-1", {
            parent_only: false,
            page: 1,
            size: 8
        });

        expect(mockedPrisma.service.count).toHaveBeenCalledWith({
            where: {
                isActive: true
            }
        });
    });

    it("should filter case-insensitively by name or description when search is provided", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });
        mockedPrisma.$transaction.mockResolvedValue([1, []]);

        await VillageOperatorService.getServiceList("opdes-1", {
            search: "santimas",
            parent_only: true,
            page: 2,
            size: 5
        });

        const expectedWhere = {
            isActive: true,
            parentId: null,
            OR: [
                { name: { contains: "santimas", mode: "insensitive" } },
                { description: { contains: "santimas", mode: "insensitive" } }
            ]
        };

        expect(mockedPrisma.service.count).toHaveBeenCalledWith({ where: expectedWhere });
        expect(mockedPrisma.service.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expectedWhere,
                skip: 5,
                take: 5
            })
        );
    });

    it("should return empty data and total_page 0 when no services match", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });
        mockedPrisma.$transaction.mockResolvedValue([0, []]);

        const result = await VillageOperatorService.getServiceList("opdes-1", {
            search: "tidak-ada",
            parent_only: true,
            page: 1,
            size: 8
        });

        expect(result).toEqual({
            data: [],
            paging: {
                current_page: 1,
                total_page: 0,
                size: 8,
                total_data: 0
            }
        });
    });
});