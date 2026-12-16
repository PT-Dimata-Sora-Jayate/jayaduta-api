import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";

interface ListServicesParams {
    parentId?: string;
    active?: string;
    search?: string;
}

interface ListAnnouncementsParams {
    page: number;
    limit: number;
    search?: string;
}

const DEFAULT_OFFICE_INFO = {
    address: "Jl. Nakula No.15, Delod Peken, Kec. Tabanan, Kabupaten Tabanan, Bali 82121",
    phone: "(0361) 813542",
    email: "disdukcapiltabanan@gmail.com",
    schedule: [
        { days: "Senin - Kamis", hours: "07.30 - 15.30" },
        { days: "Jumat", hours: "07.30 - 13.00" },
        { days: "Sabtu - Minggu", hours: "Tutup" },
    ],
};

function createExcerpt(text: string, maxLength = 160): string {
    const clean = text.trim();
    if (clean.length <= maxLength) return clean;
    return `${clean.slice(0, maxLength).trimEnd()}...`;
}

export class PublicService {
    public static async listServices(params: ListServicesParams) {
        const where: Prisma.ServiceWhereInput = {};

        if (params.parentId === "null") {
            where.parentId = null;
        } else if (params.parentId) {
            where.parentId = params.parentId;
        }

        if (params.active === "true") {
            where.isActive = true;
        } else if (params.active === "false") {
            where.isActive = false;
        }

        if (params.search && params.search.length > 0) {
            where.OR = [
                { name: { contains: params.search, mode: "insensitive" } },
                { code: { contains: params.search, mode: "insensitive" } },
                { description: { contains: params.search, mode: "insensitive" } },
            ];
        }

        const services = await prisma.service.findMany({
            where,
            orderBy: [{ code: "asc" }, { name: "asc" }],
            select: {
                id: true,
                parentId: true,
                code: true,
                name: true,
                category: true,
                description: true,
                isActive: true,
                _count: {
                    select: { children: true },
                },
            },
        });

        return services.map((item) => ({
            id: item.id,
            parentId: item.parentId,
            code: item.code,
            name: item.name,
            category: item.category,
            description: item.description,
            isActive: item.isActive,
            hasChildren: item._count.children > 0,
        }));
    }

    public static async getServiceDetail(id: string) {
        const service = await prisma.service.findFirst({
            where: {
                id,
                isActive: true,
            },
            select: {
                id: true,
                parentId: true,
                code: true,
                name: true,
                category: true,
                description: true,
                estimatedSla: true,
                handlingUnit: true,
                feeInfo: true,
                procedureNotes: true,
                requirements: {
                    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
                    select: {
                        id: true,
                        code: true,
                        groupTitle: true,
                        name: true,
                        description: true,
                        isMandatory: true,
                        allowMultipleFiles: true,
                        maxFileSizeKb: true,
                        allowedExtensions: true,
                        templateFileUrl: true,
                    },
                },
            },
        });

        if (!service) {
            throw new AppError("Data layanan tidak ditemukan", 404);
        }

        return service;
    }

    public static async listAnnouncements(params: ListAnnouncementsParams) {
        const { page, limit, search } = params;
        const skip = (page - 1) * limit;

        const where: Prisma.AnnouncementWhereInput = {
            isPublished: true,
        };

        if (search && search.length > 0) {
            where.OR = [
                { title: { contains: search, mode: "insensitive" } },
                { content: { contains: search, mode: "insensitive" } },
            ];
        }

        const [totalItems, items] = await prisma.$transaction([
            prisma.announcement.count({ where }),
            prisma.announcement.findMany({
                where,
                skip,
                take: limit,
                orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
                select: {
                    id: true,
                    title: true,
                    content: true,
                    publishedAt: true,
                    createdAt: true,
                },
            }),
        ]);

        const totalPages = Math.max(1, Math.ceil(totalItems / limit));

        return {
            data: items.map((item) => ({
                id: item.id,
                title: item.title,
                excerpt: createExcerpt(item.content),
                content: item.content,
                publishedAt: item.publishedAt ?? item.createdAt,
            })),
            paging: {
                page,
                limit,
                totalItems,
                totalPages,
            },
        };
    }

    public static async getAnnouncementDetail(id: string) {
        const item = await prisma.announcement.findFirst({
            where: {
                id,
                isPublished: true,
            },
            select: {
                id: true,
                title: true,
                content: true,
                publishedAt: true,
                createdAt: true,
            },
        });

        if (!item) {
            throw new AppError("Info tidak ditemukan", 404);
        }

        return {
            id: item.id,
            title: item.title,
            content: item.content,
            publishedAt: item.publishedAt ?? item.createdAt,
        };
    }

    public static async getOfficeInfo() {
        const settings = await prisma.systemSetting.findMany({
            where: {
                settingKey: {
                    in: ["OFFICE_ADDRESS", "OFFICE_PHONE", "OFFICE_EMAIL", "OFFICE_SCHEDULE"],
                },
            },
            select: {
                settingKey: true,
                settingValue: true,
            },
        });

        const map = new Map(settings.map((s) => [s.settingKey, s.settingValue]));

        let schedule = DEFAULT_OFFICE_INFO.schedule;
        const rawSchedule = map.get("OFFICE_SCHEDULE");
        if (rawSchedule) {
            try {
                const parsed = JSON.parse(rawSchedule);
                if (Array.isArray(parsed)) {
                    schedule = parsed;
                }
            } catch {
                // Gunakan jadwal default jika format JSON di database belum valid
            }
        }

        return {
            address: map.get("OFFICE_ADDRESS") ?? DEFAULT_OFFICE_INFO.address,
            phone: map.get("OFFICE_PHONE") ?? DEFAULT_OFFICE_INFO.phone,
            email: map.get("OFFICE_EMAIL") ?? DEFAULT_OFFICE_INFO.email,
            schedule,
        };
    }
}