import {ApplicationStatus, PrintStatus} from "@prisma/client";
import {prisma} from "../config/prisma";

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
}