import fs from "fs";
import path from "path";
import {ApplicationStatus, PrintStatus} from "@prisma/client";
import {prisma} from "../config/prisma";
import {AppError} from "../util/app-error";
import {decryptText} from "../util/crypto-helper";
import {AUDIT_CATEGORIES} from "../util/audit-categories";
import {AuditLogService} from "./audit-log-service";
import {createHash} from "crypto";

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

        const nextAvatarUrl = input.avatarFile?.filename ? "/uploads/avatars/" + input.avatarFile.filename : existingUser.avatarUrl;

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
}