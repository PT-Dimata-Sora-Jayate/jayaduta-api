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
            findMany: jest.fn(),
            findFirst: jest.fn()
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

describe("getSubServices", () => {
    const mockedPrisma = prisma as unknown as {
        user: { findUnique: jest.Mock };
        service: { findFirst: jest.Mock; findMany: jest.Mock };
    };

    const validServiceId = "550e8400-e29b-41d4-a716-446655440000";

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should throw 401 AppError when user does not exist", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue(null);

        await expect(
            VillageOperatorService.getSubServices("user-not-found", validServiceId)
        ).rejects.toMatchObject({
            message: "Sesi telah berakhir. Silahkan login kembali",
            statusCode: 401
        });

        await expect(
            VillageOperatorService.getSubServices("user-not-found", validServiceId)
        ).rejects.toBeInstanceOf(AppError);

        expect(mockedPrisma.service.findFirst).not.toHaveBeenCalled();
        expect(mockedPrisma.service.findMany).not.toHaveBeenCalled();
    });

    it("should throw 404 AppError when parent service does not exist or is inactive", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });
        mockedPrisma.service.findFirst.mockResolvedValue(null);

        await expect(
            VillageOperatorService.getSubServices("opdes-1", validServiceId)
        ).rejects.toMatchObject({
            message: "Layanan tidak ditemukan",
            statusCode: 404
        });

        expect(mockedPrisma.service.findFirst).toHaveBeenCalledWith({
            where: {
                id: validServiceId,
                isActive: true
            },
            select: { id: true }
        });
        expect(mockedPrisma.service.findMany).not.toHaveBeenCalled();
    });

    it("should return mapped active sub-services ordered by code and name", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });
        mockedPrisma.service.findFirst.mockResolvedValue({ id: validServiceId });

        const mockSubServices = [
            {
                id: "sub-1",
                parentId: validServiceId,
                code: "AK-001-A",
                name: "Akta Kelahiran Anak Ayah dan Ibu",
                description:
                    "Diterbitkan untuk anak-anak yang lahir dari perkawinan sah secara hukum dan tercatat dalam buku nikah atau akta perkawinan"
            },
            {
                id: "sub-2",
                parentId: validServiceId,
                code: "AK-001-B",
                name: "Akta Kelahiran Anak Seorang Ibu",
                description: null
            }
        ];

        mockedPrisma.service.findMany.mockResolvedValue(mockSubServices);

        const result = await VillageOperatorService.getSubServices("opdes-1", validServiceId);

        expect(mockedPrisma.service.findMany).toHaveBeenCalledWith({
            where: {
                parentId: validServiceId,
                isActive: true
            },
            select: {
                id: true,
                parentId: true,
                code: true,
                name: true,
                description: true
            },
            orderBy: [
                { code: "asc" },
                { name: "asc" }
            ]
        });

        expect(result).toEqual([
            {
                id: "sub-1",
                parent_id: validServiceId,
                code: "AK-001-A",
                name: "Akta Kelahiran Anak Ayah dan Ibu",
                description:
                    "Diterbitkan untuk anak-anak yang lahir dari perkawinan sah secara hukum dan tercatat dalam buku nikah atau akta perkawinan"
            },
            {
                id: "sub-2",
                parent_id: validServiceId,
                code: "AK-001-B",
                name: "Akta Kelahiran Anak Seorang Ibu",
                description: null
            }
        ]);
    });

    it("should return empty array when active parent service has no active sub-services", async () => {
        mockedPrisma.user.findUnique.mockResolvedValue({ id: "opdes-1" });
        mockedPrisma.service.findFirst.mockResolvedValue({ id: validServiceId });
        mockedPrisma.service.findMany.mockResolvedValue([]);

        const result = await VillageOperatorService.getSubServices("opdes-1", validServiceId);

        expect(result).toEqual([]);
    });
});