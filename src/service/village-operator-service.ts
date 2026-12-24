import fs from "fs";
import path from "path";
import {ApplicationStatus, PrintStatus, Prisma} from "@prisma/client";
import {prisma} from "../config/prisma";
import {AppError} from "../util/app-error";
import {decryptText} from "../util/crypto-helper";
import {AUDIT_CATEGORIES} from "../util/audit-categories";
import {AuditLogService} from "./audit-log-service";
import {createHash} from "crypto";
import {APPLICATION_STATUS_LABEL} from "../util/application-status";

export interface VillageOperatorDashboardSummary {
    total_applications: number;
    new_applications_today: number;
    need_revision_count: number;
    completed_documents_count: number;
    ready_to_print_count: number;
}

export interface VillageOperatorDashboardServiceItem {
    id: string;
    code: string;
    name: string;
    category: string | null;
    description: string | null;
}

export interface VillageOperatorDashboardResponse {
    summary: VillageOperatorDashboardSummary;
    active_services_count: number;
    services: VillageOperatorDashboardServiceItem[];
}

export interface VillageOperatorProfileResponse {
    id: string;
    full_name: string;
    role: string;
    nik: string;
    email: string;
    phone_number: string;
    assigned_area: string | null;
    avatar_url: string | null;
}

export interface VillageOperatorNotificationPreferenceItem {
    preference_id: string;
    code: string;
    title: string;
    is_enabled: boolean;
}

export interface VillageOperatorActivityLogItem {
    id: string;
    logged_at: Date;
    activity: string;
    description: string;
}

export interface VillageOperatorAccountResponse {
    profile: VillageOperatorProfileResponse;
    notification_preferences: VillageOperatorNotificationPreferenceItem[];
    activity_logs: VillageOperatorActivityLogItem[];
}

export interface UpdateVillageOperatorProfileInput {
    email: string;
    phoneNumber: string;
    avatarFile?: {
        filename?: string;
        path?: string;
    } | null;
    ipAddress?: string | null;
    userAgent?: string | null;
}

export interface UpdateNotificationPreferenceInput {
    preferenceId: string;
    isEnabled: boolean;
    ipAddress?: string | null;
    userAgent?: string | null;
}

export interface LogoutVillageOperatorInput {
    sessionId?: string | null;
    refreshToken?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
}

export interface GetApplicationsQueueQuery {
    search?: string;
    serviceId?: string;
    submissionDate?: string;
    page: number;
    size: number;
}

export interface QueueApplicationItem {
    id: string;
    applicant_name: string;
    nik: string;
    service_name: string;
    submitted_date: string;
    status: string;
}

export interface GetApplicationsQueueResult {
    data: {
        total_queue: number;
        items: QueueApplicationItem[];
    },
    paging: {
        current_page: number;
        total_page: number;
        size: number;
        total_data: number;
    }
}

export interface GetServiceListQuery {
    search?: string;
    parent_only: boolean;
    page: number;
    size: number;
}

export interface ServiceListItem {
    id: string;
    code: string;
    name: string;
    description: string | null;
    has_sub_services: boolean;
}

export interface GetServiceListResult {
    data: ServiceListItem[],
    paging: {
        current_page: number;
        total_page: number;
        size: number;
        total_data: number;
    }
}

export interface SubServiceItem {
    id: string;
    parent_id: string | null;
    code: string;
    name: string;
    description: string | null;
}

export class VillageOperatorService {
    static async getDashboard(userId: string): Promise<VillageOperatorDashboardResponse> {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

        const operator = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true,
                villageId: true,
                assignedVillages: {
                    select: {
                        villageId: true
                    }
                }
            }
        });

        const villageIds = Array.from(new Set(
            [
                operator?.villageId,
                ...(operator?.assignedVillages.map((item) => item.villageId) ?? [])
            ].filter((id): id is string => Boolean(id))
        ));

        const applicationScopeWhere = villageIds.length > 0 ? {
            OR: [{submittedByOpdesId: userId}, {villageId: {in: villageIds}}]
        } : {submmittedByOpdesId: userId};

        const [totalApplications, newApplicationsToday, needRevisionCount,
               completedDocumentsCount, readyToPrintCount, activeServices] = await Promise.all([
           prisma.application.count({
               where: applicationScopeWhere
           }),
           prisma.application.count({
               where: {
                   AND: [applicationScopeWhere, {createdAt: {gte: startOfToday}}]
               }
           }),
            prisma.application.count({
                where: {
                    AND: [
                        applicationScopeWhere,
                        {
                            status: {
                                in: [
                                    ApplicationStatus.PERLU_REVISI,
                                    ApplicationStatus.MENUNGGU_REVISI,
                                    ApplicationStatus.MENUNGGU_PERBAIKAN
                                ]
                            }
                        }
                    ]
                }
            }),
            prisma.application.count({
                where: {
                    AND: [
                        applicationScopeWhere,
                        {
                            status: {
                                in: [
                                    ApplicationStatus.SELESAI,
                                    ApplicationStatus.DOKUMEN_SELESAI
                                ]
                            }
                        }
                    ]
                }
            }),
            prisma.application.count({
                where: {
                    AND: [
                        applicationScopeWhere,
                        {
                            status: {
                                in: [
                                    ApplicationStatus.SELESAI,
                                    ApplicationStatus.DOKUMEN_SELESAI
                                ]
                            }
                        },
                        {
                            printStatus: PrintStatus.SIAP_CETAK
                        }
                    ]
                }
            }),
            prisma.service.findMany({
                where: {
                    isActive: true,
                    parentId: null
                },
                orderBy: {
                    createdAt: "asc"
                },
                select: {
                    id: true,
                    code: true,
                    name: true,
                    category: true,
                    description: true
                }
            })
        ]);

        return {
            summary: {
                total_applications: totalApplications,
                new_applications_today: newApplicationsToday,
                need_revision_count: needRevisionCount,
                completed_documents_count: completedDocumentsCount,
                ready_to_print_count: readyToPrintCount
            },
            active_services_count: activeServices.length,
            services: activeServices
        };
    }

    static async getAccountSettings(userId: string): Promise<VillageOperatorAccountResponse> {
        const user = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true,
                fullName: true,
                nikEncrypted: true,
                email: true,
                phoneNumber: true,
                avatarUrl: true,
                village: {
                    select: {
                        name: true
                    }
                },
                assignedVillages: {
                    select: {
                        village: {
                            select: {
                                name: true
                            }
                        }
                    }
                },
                userNotificationPreferences: {
                    select: {
                        preferenceId: true,
                        isEnabled: true
                    }
                },
                auditLogs: {
                    orderBy: {
                        createdAt: "desc"
                    },
                    take: 20,
                    select: {
                        id: true,
                        createdAt: true,
                        actionCategory: true,
                        description: true
                    }
                }
            }
        });

        if(!user) throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);

        const preferencesMaster = await prisma.notificationPreference.findMany({
            where: {
                isActive: true,
                targetRole: {
                    in: ["ALL", "OPERATOR_DESA"]
                }
            },
            orderBy: {
                sortOrder: "asc"
            },
            select: {
                id: true,
                code: true,
                title: true,
                defaultEnabled: true
            }
        });

        const userPrefMap = new Map<string, boolean>(
            user.userNotificationPreferences.map(item => [item.preferenceId, item.isEnabled])
        );

        const assignedNames = Array.from(
            new Set(
                [
                    user.village?.name,
                    ...user.assignedVillages.map(item => item.village.name)
                ].filter((name): name is string => Boolean(name))
            )
        );

        return {
            profile: {
                id: user.id,
                full_name: user.fullName,
                role: "Operator Desa",
                nik: decryptText(user.nikEncrypted),
                email: user.email,
                phone_number: user.phoneNumber,
                assigned_area: assignedNames.length > 0 ? assignedNames.join(", ") : null,
                avatar_url: user.avatarUrl
            },
            notification_preferences: preferencesMaster.map(pref => ({
                preference_id: pref.id,
                code: pref.code,
                title: pref.title,
                is_enabled: userPrefMap.has(pref.id) ? Boolean(userPrefMap.get(pref.id)) : pref.defaultEnabled
            })),
            activity_logs: user.auditLogs.map(log => ({
                id: log.id,
                logged_at: log.createdAt,
                activity: log.actionCategory,
                description: log.description
            }))
        };
    }

    static async updateAccountProfile(userId: string, input: UpdateVillageOperatorProfileInput): Promise<VillageOperatorProfileResponse> {
        const existingUser = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true,
                email: true,
                phoneNumber: true,
                avatarUrl: true
            }
        });

        if(!existingUser) throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);

        const normalizedEmail = input.email.trim().toLowerCase();
        const normalizedphone = input.phoneNumber.trim();

        const emailOwner = await prisma.user.findFirst({
            where: {
                email: {
                    equals: normalizedEmail,
                    mode: "insensitive"
                },
                id: {
                    not: userId
                }
            },
            select: {
                id: true
            }
        });

        if(emailOwner) throw new AppError("Email sudah digunakan oleh akun lain", 409);
        const baseUrl = process.env.PUBLIC_API_URL?.replace(/\/$/, "");

        const nextAvatarUrl = input.avatarFile?.filename ? baseUrl + "/uploads/avatars/" + input.avatarFile.filename : existingUser.avatarUrl;

        const updatedUser = await prisma.user.update({
            where: {
                id: userId
            },
            data: {
                email: normalizedEmail,
                phoneNumber: normalizedphone,
                avatarUrl: nextAvatarUrl
            },
            select: {
                id: true,
                fullName: true,
                nikEncrypted: true,
                email: true,
                phoneNumber: true,
                avatarUrl: true,
                village: {
                    select: {
                        name: true
                    }
                },
                assignedVillages: {
                    select: {
                        village: {
                            select: {
                                name: true
                            }
                        }
                    }
                }
            }
        });

        if(input.avatarFile?.filename && existingUser.avatarUrl && existingUser.avatarUrl.startsWith("/uploads/avatars")){
            const oldFileName = path.basename(existingUser.avatarUrl);
            const oldFilePath = path.resolve(process.cwd(), "uploads", "avatars", oldFileName);

            if(fs.existsSync(oldFilePath)) fs.unlink(oldFilePath, () => undefined);
        }

        const assignedNames = Array.from(new Set([
            updatedUser.village?.name,
            ...updatedUser.assignedVillages.map(item => item.village.name)
        ].filter((name): name is string => Boolean(name))));

        await AuditLogService.record({
            userId,
            actionCategory: AUDIT_CATEGORIES.USER_MANAGEMENT,
            moduleName: "Ubah Profil Akun",
            isSuccess: true,
            description: "Memperbarui profil akun Operator Desa",
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null
        });

        return {
            id: updatedUser.id,
            full_name: updatedUser.fullName,
            role: "Operator Desa",
            nik: decryptText(updatedUser.nikEncrypted),
            email: updatedUser.email,
            phone_number: updatedUser.phoneNumber,
            assigned_area: assignedNames.length > 0 ? assignedNames.join(", ") : null,
            avatar_url: updatedUser.avatarUrl
        };
    }

    static async updateNotificationPreference(userId: string, input: UpdateNotificationPreferenceInput): Promise<VillageOperatorNotificationPreferenceItem> {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true }
        });

        if (!user) {
            throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);
        }

        const preference = await prisma.notificationPreference.findFirst({
            where: {
                id: input.preferenceId,
                isActive: true,
                targetRole: {
                    in: ["ALL", "OPERATOR_DESA"]
                }
            },
            select: {
                id: true,
                code: true,
                title: true
            }
        });

        if (!preference) throw new AppError("Preferensi notifikasi tidak ditemukan", 404);

        const saved = await prisma.userNotificationPreference.upsert({
            where: {
                userId_preferenceId: {
                    userId,
                    preferenceId: preference.id
                }
            },
            create: {
                userId,
                preferenceId: preference.id,
                isEnabled: input.isEnabled
            },
            update: {
                isEnabled: input.isEnabled
            },
            select: {
                isEnabled: true
            }
        });

        await AuditLogService.record({
            userId,
            actionCategory: AUDIT_CATEGORIES.USER_MANAGEMENT,
            moduleName: "Ubah Preferensi Notifikasi",
            isSuccess: true,
            description: `Mengubah preferensi notifikasi ${preference.code} menjadi ${saved.isEnabled ? "aktif" : "nonaktif"}`,
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null
        });

        return {
            preference_id: preference.id,
            code: preference.code,
            title: preference.title,
            is_enabled: saved.isEnabled
        };
    }

    static async logout(userId: string, input: LogoutVillageOperatorInput): Promise<void>{
        const user = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true
            }
        });

        if(!user) throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);

        const now = new Date();
        const refreshTokenHash = input.refreshToken ? createHash("sha256").update(input.refreshToken).digest("hex") : null;

        if(input.sessionId && refreshTokenHash){
            await prisma.userSession.updateMany({
                where: {
                    id: input.sessionId,
                    userId,
                    refreshTokenHash,
                    revokedAt: null
                },
                data: {
                    revokedAt: now
                }
            });
        } else if (input.sessionId) {
            await prisma.userSession.updateMany({
                where: {
                    id: input.sessionId,
                    userId,
                    revokedAt: null
                },
                data: { revokedAt: now }
            });
        } else if(refreshTokenHash){
            await prisma.userSession.updateMany({
                where: {
                    userId,
                    refreshTokenHash,
                    revokedAt: null
                }, data : {
                    revokedAt: now
                }
            });
        }

        await AuditLogService.record({
            userId,
            actionCategory: AUDIT_CATEGORIES.AUTH,
            moduleName: "Logout",
            isSuccess: true,
            description: "Berhasil keluar dari sistem",
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null
        });
    }

    static async getApplicationsQueue(userId: string, query: GetApplicationsQueueQuery): Promise<GetApplicationsQueueResult>{
        const operator = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true,
                villageId: true,
                assignedVillages: {
                    select: {
                        villageId: true
                    }
                }
            }
        });

        if(!operator) throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);

        const villageIds = Array.from(new Set(
            [
                operator.villageId,
                ...operator.assignedVillages.map(v => v.villageId)
            ].filter((id): id is string => Boolean(id))
        ));

        const whereClause: Record<string, unknown> = {
            status: {
                in: [
                    ApplicationStatus.DIPROSES_DUKCAPIL,
                    ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN
                ]
            }
        };

        if(villageIds.length > 0) whereClause.villageId = {in: villageIds};
        if(query.serviceId) whereClause.serviceId = query.serviceId;
        if(query.submissionDate){
            const startOfDay = new Date(query.submissionDate + "T00:00:00.000Z");
            const endOfDay = new Date(query.submissionDate + "T23:59:59.999Z");

            whereClause.createdAt = {
                gte: startOfDay,
                lte: endOfDay
            }
        }

        const trimmedSearch = query.search?.trim();
        if(trimmedSearch){
            const nikHash = createHash("sha256").update(trimmedSearch).digest("hex");
            whereClause.OR = [
                {
                    applicantName: {
                        contains: trimmedSearch,
                        mode: "insensitive"
                    }
                },
                {
                    applicantNikHash: nikHash
                }
            ];
        }

        const [totalData, rows] = await Promise.all([
            prisma.application.count({where: whereClause}),
            prisma.application.findMany({
                where: whereClause,
                orderBy: {createdAt: "desc"},
                skip: (query.page - 1) * query.size,
                take: query.size,
                select: {
                    id: true,
                    applicantName: true,
                    applicantNikEncrypted: true,
                    createdAt: true,
                    status: true,
                    service: {
                        select: {
                            name: true
                        }
                    }
                }
            })
        ]);

        const totalPage = totalData === 0 ? 0 : Math.ceil(totalData / query.size);

        const items: QueueApplicationItem[] = rows.map(row => ({
            id: row.id,
            applicant_name: row.applicantName,
            nik: decryptText(row.applicantNikEncrypted),
            service_name: row.service.name,
            submitted_date: row.createdAt.toISOString().slice(0, 10),
            status: APPLICATION_STATUS_LABEL[row.status]
        }));

        return {
            data: {
                total_queue: totalData,
                items
            },
            paging: {
                current_page: query.page,
                total_page: totalPage,
                size: query.size,
                total_data: totalData
            }
        };
    }

    static async getServiceList(userId: string, query: GetServiceListQuery): Promise<GetServiceListResult> {
        const user = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true
            }
        });

        if(!user) throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);

        const where: Prisma.ServiceWhereInput = {
            isActive: true,
            ...(query.parent_only ? {parentId: null} : {}),
            ...(query.search ?
                {
                    OR: [
                        {name: {contains: query.search, mode: "insensitive"}},
                        {description: {contains: query.search, mode: "insensitive"}}
                    ]
                } : {}
            )
        };

        const page = Math.max(1, Number.parseInt(String(query.page ?? 1), 10) || 1);
        const size = Math.max(1, Number.parseInt(String(query.size ?? 15), 10) || 15);
        const skip = (page - 1) * size;

        const [totalData, services] = await prisma.$transaction([
            prisma.service.count({where}),
            prisma.service.findMany({
                where,
                select: {
                    id: true,
                    code: true,
                    name: true,
                    description: true,
                    _count: {
                        select: {
                            children: {
                                where: {
                                    isActive: true
                                }
                            }
                        }
                    }
                },
                orderBy: [{code: "asc"}, {name: "asc"}],
                skip,
                take: size
            })
        ]);

        return {
            data: services.map(s => ({
                id: s.id,
                code: s.code,
                name: s.name,
                description: s.description,
                has_sub_services: s._count.children > 0
            })),
            paging: {
                current_page: page,
                total_page: totalData === 0 ? 0 : Math.ceil(totalData / query.size),
                size,
                total_data: totalData
            }
        };
    }

    static async getSubServices(userId: string, serviceId: string): Promise<SubServiceItem[]> {
        const user = await prisma.user.findUnique({
            where: {
                id: userId
            },
            select: {
                id: true
            }
        });

        if(!user) throw new AppError("Sesi telah berakhir. Silahkan login kembali", 401);

        const parentService = await prisma.service.findFirst({
            where: {
                id: serviceId,
                isActive: true
            },
            select: {
                id: true
            }
        });

        if(!parentService) throw new AppError("Layanan tidak ditemukan", 404);

        const subServices = await prisma.service.findMany({
            where: {
                parentId: serviceId,
                isActive: true
            },
            select: {
                id: true,
                parentId: true,
                code: true,
                name: true,
                description: true
            },
            orderBy: [{code: "asc"}, {name: "asc"}]
        });

        return subServices.map(item => ({
            id: item.id,
            parent_id: item.parentId,
            code: item.code,
            name: item.name,
            description: item.description
        }));
    }
}