import fs from "fs";
import path from "path";
import {
    ApplicationStatus,
    AuditRiskLevel,
    DocumentActionType,
    DocumentCategory,
    Prisma,
    SurveyRespondentRole,
} from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import { decryptText } from "../util/crypto-helper";

export type UiStatus =
    | "DIPROSES_DESA"
    | "PENDING"
    | "DIREVISI"
    | "DIPROSES_DUKCAPIL"
    | "SELESAI";

const UI_STATUS_META: Record<UiStatus, { label: string; statuses: ApplicationStatus[] }> = {
    DIPROSES_DESA: {
        label: "Diproses Desa",
        statuses: [ApplicationStatus.DIPROSES_DESA],
    },
    PENDING: {
        label: "Pending",
        statuses: [ApplicationStatus.PERLU_REVISI, ApplicationStatus.MENUNGGU_REVISI],
    },
    DIREVISI: {
        label: "Direvisi",
        statuses: [
            ApplicationStatus.MENUNGGU_PERBAIKAN,
            ApplicationStatus.BELUM_DIPROSES_USULAN_PERBAIKAN,
            ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN,
        ],
    },
    DIPROSES_DUKCAPIL: {
        label: "Diproses Dukcapil",
        statuses: [
            ApplicationStatus.BELUM_DIPROSES,
            ApplicationStatus.DIPROSES_DUKCAPIL,
            ApplicationStatus.TERVALIDASI,
            ApplicationStatus.DIPROSES_SIAK,
            ApplicationStatus.DOKUMEN_SELESAI,
        ],
    },
    SELESAI: {
        label: "Selesai",
        statuses: [ApplicationStatus.SELESAI],
    },
};

function mapStatusToUi(status: ApplicationStatus | string): {
    uiStatus: UiStatus;
    uiStatusLabel: string;
} {
    const raw = String(status).toUpperCase().replace(/\s+/g, "_");
    for (const [uiStatus, meta] of Object.entries(UI_STATUS_META) as [
        UiStatus,
        (typeof UI_STATUS_META)[UiStatus],
    ][]) {
        if (meta.statuses.some((s) => String(s) === raw)) {
            return { uiStatus, uiStatusLabel: meta.label };
        }
    }
    return { uiStatus: "DIPROSES_DUKCAPIL", uiStatusLabel: "Diproses Dukcapil" };
}

function safeDecryptNik(encrypted: string): string {
    try {
        return decryptText(encrypted);
    } catch {
        return encrypted;
    }
}

function buildSteps(currentUiStatus: UiStatus) {
    const order: { key: string; label: string; uiStatus: UiStatus }[] = [
        { key: "DIAJUKAN", label: "Permohonan Diajukan", uiStatus: "DIPROSES_DESA" },
        { key: "DIPROSES_DESA", label: "Permohonan Diproses Desa", uiStatus: "DIPROSES_DESA" },
        { key: "PENDING", label: "Permohonan Pending", uiStatus: "PENDING" },
        { key: "DIREVISI", label: "Permohonan Direvisi", uiStatus: "DIREVISI" },
        { key: "DIPROSES_DUKCAPIL", label: "Permohonan Diproses Dukcapil", uiStatus: "DIPROSES_DUKCAPIL" },
        { key: "SELESAI", label: "Permohonan Selesai", uiStatus: "SELESAI" },
    ];

    const activeIdx =
        currentUiStatus === "DIPROSES_DESA"
            ? 1
            : currentUiStatus === "PENDING"
              ? 2
              : currentUiStatus === "DIREVISI"
                ? 3
                : currentUiStatus === "DIPROSES_DUKCAPIL"
                  ? 4
                  : 5;

    return order.map((step, index) => ({
        key: step.key,
        label: step.label,
        state: index < activeIdx ? "DONE" : index === activeIdx ? "CURRENT" : "UPCOMING",
    }));
}

function getRatingLabel(avg: number): string {
    if (avg >= 4.5) return "Sangat Puas";
    if (avg >= 3.5) return "Puas";
    if (avg >= 2.5) return "Cukup";
    if (avg > 0) return "Kurang Puas";
    return "-";
}

export class CitizenService {
    // GET /api/v1/citizen/dashboard
    public static async getDashboard(userId: string) {
        const app = await prisma.application.findFirst({
            where: {
                citizenUserId: userId,
                status: { not: ApplicationStatus.SELESAI },
            },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                ticketNumber: true,
                status: true,
                estimatedCompletionAt: true,
                service: {
                    select: { name: true, estimatedSla: true },
                },
            },
        });

        if (!app) {
            return { activeApplication: null };
        }

        const { uiStatus, uiStatusLabel } = mapStatusToUi(app.status);

        return {
            activeApplication: {
                id: app.id,
                ticketNumber: app.ticketNumber,
                serviceName: app.service.name,
                uiStatus,
                uiStatusLabel,
                estimatedCompletionAt: app.estimatedCompletionAt,
                estimatedDaysLabel: app.service.estimatedSla ?? "-",
                steps: buildSteps(uiStatus),
            },
        };
    }

    // GET /api/v1/citizen/applications
    public static async listApplications(
        userId: string,
        params: { uiStatus?: string; page: number; limit: number }
    ) {
        const { uiStatus, page, limit } = params;
        const skip = (page - 1) * limit;

        const where: Prisma.ApplicationWhereInput = {
            citizenUserId: userId,
        };

        if (uiStatus && uiStatus in UI_STATUS_META) {
            where.status = { in: UI_STATUS_META[uiStatus as UiStatus].statuses };
        }

        const [totalItems, items] = await prisma.$transaction([
            prisma.application.count({ where }),
            prisma.application.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
                select: {
                    id: true,
                    ticketNumber: true,
                    applicantName: true,
                    applicantNikEncrypted: true,
                    status: true,
                    createdAt: true,
                    service: { select: { name: true } },
                    village: { select: { name: true } },
                },
            }),
        ]);

        const totalPages = Math.max(1, Math.ceil(totalItems / limit));

        return {
            data: items.map((item) => {
                const mapped = mapStatusToUi(item.status);
                return {
                    id: item.id,
                    ticketNumber: item.ticketNumber,
                    applicantName: item.applicantName,
                    nik: safeDecryptNik(item.applicantNikEncrypted),
                    serviceName: item.service.name,
                    submittedAt: item.createdAt,
                    villageName: item.village.name,
                    uiStatus: mapped.uiStatus,
                    uiStatusLabel: mapped.uiStatusLabel,
                };
            }),
            paging: {
                page,
                limit,
                totalItems,
                totalPages,
            },
        };
    }

    // GET /api/v1/citizen/applications/:id
    public static async getApplicationDetail(
        userId: string,
        id: string,
        meta: { ipAddress?: string; userAgent?: string }
    ) {
        const app = await prisma.application.findFirst({
            where: { id, citizenUserId: userId },
            select: {
                id: true,
                ticketNumber: true,
                applicantName: true,
                applicantNikEncrypted: true,
                status: true,
                generalRevisionNote: true,
                hasCitizenSurvey: true,
                estimatedCompletionAt: true,
                completedAt: true,
                createdAt: true,
                service: { select: { name: true } },
                village: { select: { name: true } },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        await prisma.auditLog.create({
            data: {
                userId,
                actionCategory: "AKSES_DATA_SENSITIF",
                moduleName: "PORTAL_MASYARAKAT",
                referenceNumber: app.ticketNumber,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: true,
                description: `Masyarakat melihat detail permohonan ${app.ticketNumber}`,
                ipAddress: meta.ipAddress ?? null,
                userAgent: meta.userAgent ?? null,
            },
        });

        const { uiStatus, uiStatusLabel } = mapStatusToUi(app.status);

        return {
            id: app.id,
            ticketNumber: app.ticketNumber,
            applicantName: app.applicantName,
            nik: safeDecryptNik(app.applicantNikEncrypted),
            serviceName: app.service.name,
            submittedAt: app.createdAt,
            villageName: app.village.name,
            uiStatus,
            uiStatusLabel,
            estimatedCompletionAt: app.estimatedCompletionAt,
            completedAt: app.completedAt,
            hasCitizenSurvey: app.hasCitizenSurvey,
            generalRevisionNote: uiStatus === "PENDING" ? app.generalRevisionNote : null,
        };
    }

    // GET /api/v1/citizen/applications/:id/timeline
    public static async getApplicationTimeline(userId: string, id: string) {
        const app = await prisma.application.findFirst({
            where: { id, citizenUserId: userId },
            select: { id: true },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        const logs = await prisma.applicationStatusLog.findMany({
            where: { applicationId: id },
            orderBy: { createdAt: "asc" },
            select: {
                toStatus: true,
                note: true,
                createdAt: true,
            },
        });

        return logs.map((log) => {
            const { uiStatus, uiStatusLabel } = mapStatusToUi(log.toStatus);
            const isRevision = uiStatus === "PENDING";

            return {
                toStatus: log.toStatus,
                uiStatus,
                label: isRevision ? "Perlu perbaikan berkas" : uiStatusLabel,
                at: log.createdAt,
                note: isRevision ? log.note : null,
            };
        });
    }

    // GET /api/v1/citizen/documents
    public static async listDocuments(
        userId: string,
        params: { page: number; limit: number }
    ) {
        const { page, limit } = params;
        const skip = (page - 1) * limit;

        const where: Prisma.ApplicationDocumentWhereInput = {
            documentCategory: DocumentCategory.HASIL_LAYANAN,
            isLatest: true,
            application: {
                citizenUserId: userId,
                status: ApplicationStatus.SELESAI,
            },
        };

        const [totalItems, docs] = await prisma.$transaction([
            prisma.applicationDocument.count({ where }),
            prisma.applicationDocument.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
                select: {
                    id: true,
                    applicationId: true,
                    documentTitle: true,
                    createdAt: true,
                    application: {
                        select: {
                            archiveRegisterNumber: true,
                            completedAt: true,
                            hasCitizenSurvey: true,
                            service: { select: { name: true } },
                        },
                    },
                },
            }),
        ]);

        const totalPages = Math.max(1, Math.ceil(totalItems / limit));

        return {
            data: docs.map((doc) => ({
                id: doc.id,
                applicationId: doc.applicationId,
                documentTitle: doc.documentTitle,
                serviceName: doc.application.service.name,
                documentNumber: doc.application.archiveRegisterNumber,
                issuedAt: doc.application.completedAt ?? doc.createdAt,
                hasReviewed: doc.application.hasCitizenSurvey,
            })),
            paging: {
                page,
                limit,
                totalItems,
                totalPages,
            },
        };
    }

    // GET /api/v1/citizen/documents/:docId/preview
    public static async previewDocument(
        userId: string,
        docId: string,
        meta: { ipAddress?: string }
    ) {
        const doc = await prisma.applicationDocument.findFirst({
            where: {
                id: docId,
                documentCategory: DocumentCategory.HASIL_LAYANAN,
                isLatest: true,
                application: {
                    citizenUserId: userId,
                    status: ApplicationStatus.SELESAI,
                },
            },
            select: {
                id: true,
                applicationId: true,
                filePath: true,
                mimeType: true,
            },
        });

        if (!doc) {
            throw new AppError("Dokumen tidak ditemukan", 404);
        }

        await prisma.documentPrintLog.create({
            data: {
                applicationId: doc.applicationId,
                documentId: doc.id,
                userId,
                actionType: DocumentActionType.PREVIEW,
                ipAddress: meta.ipAddress ?? null,
            },
        });

        return {
            url: doc.filePath,
            mimeType: doc.mimeType,
            expiresIn: 120,
        };
    }

    // GET /api/v1/citizen/documents/:docId/download
    public static async getDocumentForDownload(
        userId: string,
        docId: string,
        meta: { ipAddress?: string }
    ) {
        const doc = await prisma.applicationDocument.findFirst({
            where: {
                id: docId,
                documentCategory: DocumentCategory.HASIL_LAYANAN,
                isLatest: true,
                application: {
                    citizenUserId: userId,
                    status: ApplicationStatus.SELESAI,
                },
            },
            select: {
                id: true,
                applicationId: true,
                fileName: true,
                filePath: true,
                application: {
                    select: { hasCitizenSurvey: true },
                },
            },
        });

        if (!doc) {
            throw new AppError("Dokumen tidak ditemukan", 404);
        }

        if (!doc.application.hasCitizenSurvey) {
            throw new AppError("Isi ulasan terlebih dahulu sebelum mengunduh dokumen", 422);
        }

        const resolvedPath = path.resolve(doc.filePath);
        if (!fs.existsSync(resolvedPath)) {
            throw new AppError("Berkas fisik dokumen belum tersedia di server", 404);
        }

        await prisma.documentPrintLog.create({
            data: {
                applicationId: doc.applicationId,
                documentId: doc.id,
                userId,
                actionType: DocumentActionType.DOWNLOAD,
                ipAddress: meta.ipAddress ?? null,
            },
        });

        return {
            filePath: resolvedPath,
            fileName: doc.fileName,
        };
    }

    // GET /api/v1/citizen/applications/:id/review-form
    public static async getReviewForm(
        userId: string,
        id: string,
        meta: { ipAddress?: string; userAgent?: string }
    ) {
        const app = await prisma.application.findFirst({
            where: { id, citizenUserId: userId },
            select: {
                id: true,
                ticketNumber: true,
                applicantName: true,
                applicantNikEncrypted: true,
                status: true,
                completedAt: true,
                hasCitizenSurvey: true,
                service: { select: { name: true, surveyFormUrl: true } },
                assignedOpduk: { select: { fullName: true } },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        if (app.status !== ApplicationStatus.SELESAI) {
            throw new AppError("Ulasan hanya bisa diisi setelah permohonan selesai", 422);
        }

        await prisma.auditLog.create({
            data: {
                userId,
                actionCategory: "AKSES_DATA_SENSITIF",
                moduleName: "PORTAL_MASYARAKAT",
                referenceNumber: app.ticketNumber,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: true,
                description: `Masyarakat membuka form ulasan permohonan ${app.ticketNumber}`,
                ipAddress: meta.ipAddress ?? null,
                userAgent: meta.userAgent ?? null,
            },
        });

        return {
            ticketNumber: app.ticketNumber,
            applicantName: app.applicantName,
            nik: safeDecryptNik(app.applicantNikEncrypted),
            serviceName: app.service.name,
            completedAt: app.completedAt,
            opdukName: app.assignedOpduk?.fullName ?? null,
            documentStatusLabel: app.hasCitizenSurvey
                ? "Sudah diulas"
                : "Selesai menunggu ulasan",
            surveyFormUrl: app.service.surveyFormUrl,
            alreadyReviewed: app.hasCitizenSurvey,
        };
    }

    // POST /api/v1/citizen/applications/:id/review
    public static async submitReview(
        userId: string,
        id: string,
        payload: { rating: number; feedbackNote?: string; externalFormConfirmed?: boolean }
    ) {
        const app = await prisma.application.findFirst({
            where: { id, citizenUserId: userId },
            select: {
                id: true,
                ticketNumber: true,
                status: true,
                hasCitizenSurvey: true,
                assignedOpdukId: true,
                service: { select: { surveyFormUrl: true } },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        if (app.status !== ApplicationStatus.SELESAI) {
            throw new AppError("Ulasan hanya bisa diisi setelah permohonan selesai", 422);
        }

        if (app.hasCitizenSurvey) {
            throw new AppError("Anda sudah mengisi ulasan untuk permohonan ini", 409);
        }

        if (app.service.surveyFormUrl && payload.externalFormConfirmed !== true) {
            throw new AppError("Validasi gagal", 400, {
                externalFormConfirmed: ["Isi link form survei terlebih dahulu"],
            });
        }

        await prisma.$transaction([
            prisma.applicationSurvey.create({
                data: {
                    applicationId: app.id,
                    respondentUserId: userId,
                    respondentRole: SurveyRespondentRole.MASYARAKAT,
                    evaluatedOpdukId: app.assignedOpdukId,
                    overallRating: payload.rating,
                    externalFormConfirmed: Boolean(payload.externalFormConfirmed),
                    feedbackNote: payload.feedbackNote ?? null,
                },
            }),
            prisma.application.update({
                where: { id: app.id },
                data: { hasCitizenSurvey: true },
            }),
        ]);

        return {
            applicationId: app.id,
            ticketNumber: app.ticketNumber,
            rating: payload.rating,
        };
    }

    // GET /api/v1/citizen/reviews
    public static async listReviews(
        userId: string,
        params: { page: number; limit: number }
    ) {
        const { page, limit } = params;
        const skip = (page - 1) * limit;

        const where: Prisma.ApplicationSurveyWhereInput = {
            respondentUserId: userId,
            respondentRole: SurveyRespondentRole.MASYARAKAT,
        };

        const [totalItems, agg, items] = await prisma.$transaction([
            prisma.applicationSurvey.count({ where }),
            prisma.applicationSurvey.aggregate({
                where,
                _avg: { overallRating: true },
            }),
            prisma.applicationSurvey.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
                select: {
                    id: true,
                    applicationId: true,
                    overallRating: true,
                    feedbackNote: true,
                    createdAt: true,
                    application: {
                        select: {
                            ticketNumber: true,
                            applicantName: true,
                            service: { select: { name: true } },
                            village: { select: { name: true } },
                        },
                    },
                },
            }),
        ]);

        const avgRaw = agg._avg.overallRating ? Number(agg._avg.overallRating) : 0;
        const averageRating = Math.round(avgRaw * 10) / 10;
        const totalPages = Math.max(1, Math.ceil(totalItems / limit));

        return {
            data: {
                summary: {
                    totalReviews: totalItems,
                    averageRating,
                    averageRatingLabel: getRatingLabel(averageRating),
                    ticketsEarned: totalItems,
                },
                items: items.map((item) => ({
                    id: item.id,
                    applicationId: item.applicationId,
                    serviceName: item.application.service.name,
                    villageName: item.application.village.name,
                    rating: Number(item.overallRating),
                    feedbackNote: item.feedbackNote,
                    ticketNumber: item.application.ticketNumber,
                    applicantName: item.application.applicantName,
                    createdAt: item.createdAt,
                })),
            },
            paging: {
                page,
                limit,
                totalItems,
                totalPages,
            },
        };
    }
}