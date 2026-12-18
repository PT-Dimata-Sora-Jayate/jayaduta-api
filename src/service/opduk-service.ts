import fs from "fs";
import path from "path";
import {
    ApplicationStatus,
    AuditRiskLevel,
    DocumentActionType,
    DocumentCategory,
    DocumentVerificationStatus,
    FieldRevisionStatus,
    Prisma,
    RevisionSource,
} from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import { decryptText, hashNik } from "../util/crypto-helper";

const QUEUE_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.BELUM_DIPROSES,
    ApplicationStatus.DIPROSES_DUKCAPIL,
    ApplicationStatus.BELUM_DIPROSES_USULAN_PERBAIKAN,
    ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN,
];

const REVISION_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.PERLU_REVISI,
    ApplicationStatus.MENUNGGU_REVISI,
];

const CORRECTION_PROPOSAL_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.BELUM_DIPROSES_USULAN_PERBAIKAN,
    ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN,
];

function safeDecrypt(cipherText: string | null | undefined): string | null {
    if (!cipherText) return null;
    try {
        return decryptText(cipherText);
    } catch {
        return cipherText;
    }
}

function getStatusLabel(status: ApplicationStatus): string {
    switch (status) {
        case ApplicationStatus.BELUM_DIPROSES:
        case ApplicationStatus.DIPROSES_DUKCAPIL:
            return "Belum Diproses";
        case ApplicationStatus.BELUM_DIPROSES_USULAN_PERBAIKAN:
        case ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN:
            return "Belum Diproses (Usulan Perbaikan)";
        case ApplicationStatus.PERLU_REVISI:
        case ApplicationStatus.MENUNGGU_REVISI:
            return "Menunggu Revisi";
        case ApplicationStatus.TERVALIDASI:
            return "Tervalidasi";
        case ApplicationStatus.DIPROSES_SIAK:
            return "Diproses SIAK";
        case ApplicationStatus.SELESAI:
        case ApplicationStatus.DOKUMEN_SELESAI:
            return "Selesai";
        default:
            return String(status);
    }
}

async function getAssignedVillageIds(userId: string, requestedVillageId?: string): Promise<string[]> {
    const assignments = await prisma.operatorVillage.findMany({
        where: { userId },
        select: { villageId: true },
    });

    const assignedIds = assignments.map((a) => a.villageId);

    if (requestedVillageId) {
        if (!assignedIds.includes(requestedVillageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }
        return [requestedVillageId];
    }

    return assignedIds;
}

async function getServiceIdsWithChildren(serviceId?: string): Promise<string[] | undefined> {
    if (!serviceId) return undefined;
    const children = await prisma.service.findMany({
        where: { parentId: serviceId },
        select: { id: true },
    });
    return [serviceId, ...children.map((c) => c.id)];
}

function buildListWhere(
    villageIds: string[],
    statuses: ApplicationStatus[],
    params: {
        search?: string;
        serviceIds?: string[];
        dateFrom?: string;
        dateTo?: string;
    }
): Prisma.ApplicationWhereInput {
    const where: Prisma.ApplicationWhereInput = {
        villageId: { in: villageIds },
        status: { in: statuses },
    };

    if (params.serviceIds && params.serviceIds.length > 0) {
        where.serviceId = { in: params.serviceIds };
    }

    if (params.dateFrom || params.dateTo) {
        where.createdAt = {
            ...(params.dateFrom ? { gte: new Date(params.dateFrom) } : {}),
            ...(params.dateTo ? { lte: new Date(params.dateTo) } : {}),
        };
    }

    if (params.search && params.search.length > 0) {
        const searchConditions: Prisma.ApplicationWhereInput[] = [
            { applicantName: { contains: params.search, mode: "insensitive" } },
            { ticketNumber: { contains: params.search, mode: "insensitive" } },
        ];
        if (/^\d{16}$/.test(params.search)) {
            searchConditions.push({ applicantNikHash: hashNik(params.search) });
        }
        where.OR = searchConditions;
    }

    return where;
}

export class OpdukService {
    // 5.1 GET /api/v1/opduk/dashboard
    public static async getDashboard(userId: string) {
        const villageIds = await getAssignedVillageIds(userId);

        const [waitingCount, validatedCount, siakCount, completedCount, parentServices] =
            await Promise.all([
                prisma.application.count({
                    where: { villageId: { in: villageIds }, status: { in: QUEUE_STATUSES } },
                }),
                prisma.application.count({
                    where: { villageId: { in: villageIds }, status: ApplicationStatus.TERVALIDASI },
                }),
                prisma.application.count({
                    where: { villageId: { in: villageIds }, status: ApplicationStatus.DIPROSES_SIAK },
                }),
                prisma.application.count({
                    where: { villageId: { in: villageIds }, status: ApplicationStatus.SELESAI },
                }),
                prisma.service.findMany({
                    where: { parentId: null, isActive: true },
                    orderBy: [{ code: "asc" }, { name: "asc" }],
                    select: {
                        id: true,
                        name: true,
                        category: true,
                        children: { select: { id: true } },
                    },
                }),
            ]);

        const services = await Promise.all(
            parentServices.map(async (svc) => {
                const ids = [svc.id, ...svc.children.map((c) => c.id)];
                const pendingCount = await prisma.application.count({
                    where: {
                        villageId: { in: villageIds },
                        serviceId: { in: ids },
                        status: { in: QUEUE_STATUSES },
                    },
                });
                return {
                    id: svc.id,
                    name: svc.name,
                    category: svc.category,
                    pendingCount,
                };
            })
        );

        return {
            summary: {
                waitingCount,
                validatedCount,
                siakCount,
                completedCount,
            },
            activeServiceCount: parentServices.length,
            services,
        };
    }

    // 5.2 GET /api/v1/opduk/applications/queue
    public static async listQueue(
        userId: string,
        params: {
            search?: string;
            villageId?: string;
            serviceId?: string;
            dateFrom?: string;
            dateTo?: string;
            page: number;
            limit: number;
            sort?: "asc" | "desc";
        }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);
        const where = buildListWhere(villageIds, QUEUE_STATUSES, {
            ...(params.search ? { search: params.search } : {}),
            ...(serviceIds ? { serviceIds } : {}),
            ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
            ...(params.dateTo ? { dateTo: params.dateTo } : {}),
        });

        const skip = (params.page - 1) * params.limit;
        const [totalItems, items] = await prisma.$transaction([
            prisma.application.count({ where }),
            prisma.application.findMany({
                where,
                skip,
                take: params.limit,
                orderBy: { createdAt: params.sort ?? "asc" },
                select: {
                    id: true,
                    ticketNumber: true,
                    applicantName: true,
                    applicantNikEncrypted: true,
                    serviceId: true,
                    status: true,
                    revisionSource: true,
                    createdAt: true,
                    service: { select: { name: true } },
                    village: { select: { name: true } },
                },
            }),
        ]);

        return {
            data: items.map((item) => ({
                id: item.id,
                ticketNumber: item.ticketNumber,
                applicantName: item.applicantName,
                nik: safeDecrypt(item.applicantNikEncrypted),
                serviceId: item.serviceId,
                serviceName: item.service.name,
                submittedAt: item.createdAt,
                villageName: item.village.name,
                status: item.status,
                statusLabel: getStatusLabel(item.status),
                isCorrectionProposal:
                    CORRECTION_PROPOSAL_STATUSES.includes(item.status) ||
                    item.revisionSource === RevisionSource.USULAN_PERBAIKAN_WARGA,
            })),
            paging: {
                page: params.page,
                limit: params.limit,
                totalItems,
                totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
            },
        };
    }

    // 5.3 GET /api/v1/opduk/applications/:id
    public static async getApplicationDetail(
        userId: string,
        id: string,
        meta: { ipAddress?: string; userAgent?: string }
    ) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            include: {
                service: {
                    include: {
                        formFields: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
                    },
                },
                village: {
                    include: { district: true },
                },
                documents: {
                    where: {
                        documentCategory: DocumentCategory.PERSYARATAN,
                        isLatest: true,
                    },
                    include: { requirement: true },
                    orderBy: { createdAt: "asc" },
                },
                fieldRevisions: {
                    orderBy: { createdAt: "desc" },
                },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }

        await prisma.auditLog.create({
            data: {
                userId,
                actionCategory: "AKSES_DATA_SENSITIF",
                moduleName: "OPERATOR_DUKCAPIL",
                referenceNumber: app.ticketNumber,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: true,
                description: `Operator Dukcapil membuka detail permohonan ${app.ticketNumber}`,
                ipAddress: meta.ipAddress ?? null,
                userAgent: meta.userAgent ?? null,
            },
        });

        const formData = (app.formData ?? {}) as Record<string, unknown>;
        const latestFieldRevMap = new Map<
            string,
            { status: FieldRevisionStatus; note: string | null }
        >();

        for (const rev of app.fieldRevisions) {
            if (!latestFieldRevMap.has(rev.fieldKey)) {
                latestFieldRevMap.set(rev.fieldKey, {
                    status: rev.status,
                    note: rev.revisionNote,
                });
            }
        }

        const sectionMap = new Map<
            string,
            {
                title: string;
                revisionCount: number;
                fields: {
                    fieldKey: string;
                    label: string;
                    value: unknown;
                    reviewStatus: string;
                    note: string | null;
                }[];
            }
        >();

        let totalRevisionCount = 0;

        for (const field of app.service.formFields) {
            if (!sectionMap.has(field.sectionName)) {
                sectionMap.set(field.sectionName, {
                    title: field.sectionName,
                    revisionCount: 0,
                    fields: [],
                });
            }

            const rev = latestFieldRevMap.get(field.fieldKey);
            const reviewStatus = rev
                ? rev.status === FieldRevisionStatus.PERLU_DIPERBAIKI
                    ? "PERLU DIPERBAIKI"
                    : "SESUAI"
                : "BELUM DIPERIKSA";

            const section = sectionMap.get(field.sectionName)!;
            if (reviewStatus === "PERLU DIPERBAIKI") {
                section.revisionCount += 1;
                totalRevisionCount += 1;
            }

            section.fields.push({
                fieldKey: field.fieldKey,
                label: field.fieldLabel,
                value: formData[field.fieldKey] ?? null,
                reviewStatus,
                note: rev?.note ?? null,
            });
        }

        const documents = app.documents.map((doc) => {
            const reviewStatus =
                doc.verificationStatus === DocumentVerificationStatus.MENUNGGU
                    ? "BELUM DIPERIKSA"
                    : doc.verificationStatus === DocumentVerificationStatus.PERLU_DIPERBAIKI
                      ? "PERLU DIPERBAIKI"
                      : "SESUAI";

            if (reviewStatus === "PERLU DIPERBAIKI") {
                totalRevisionCount += 1;
            }

            return {
                id: doc.id,
                requirementCode: doc.requirement?.code ?? null,
                label: doc.documentTitle,
                fileName: doc.fileName,
                mimeType: doc.mimeType,
                sizeBytes: doc.fileSizeBytes,
                reviewStatus,
                note: doc.revisionNote,
            };
        });

        return {
            id: app.id,
            ticketNumber: app.ticketNumber,
            status: app.status,
            statusLabel: getStatusLabel(app.status),
            serviceName: app.service.name,
            villageName: app.village.name,
            districtName: app.village.district.name,
            submittedAt: app.createdAt,
            applicant: {
                name: app.applicantName,
                nik: safeDecrypt(app.applicantNikEncrypted),
                kkNumber: safeDecrypt(app.applicantKkEncrypted),
                phone: app.applicantPhone,
                email: app.applicantEmail,
                address: app.applicantAddress,
            },
            sections: Array.from(sectionMap.values()),
            documents,
            revisionCount: totalRevisionCount,
        };
    }

    // 5.3 POST /api/v1/opduk/applications/:id/review
    public static async reviewApplication(
        userId: string,
        id: string,
        payload: {
            decision: "APPROVE" | "RETURN";
            fieldReviews: { fieldKey: string; status: "SESUAI" | "PERLU DIPERBAIKI"; note?: string }[];
            documentReviews: { documentId: string; status: "SESUAI" | "PERLU DIPERBAIKI"; note?: string }[];
            generalNote?: string;
        }
    ) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            include: {
                service: { include: { formFields: true } },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }

        if (!QUEUE_STATUSES.includes(app.status)) {
            throw new AppError("Permohonan ini sudah tidak menunggu verifikasi", 422);
        }

        const hasRejectedField = payload.fieldReviews.some((f) => f.status === "PERLU DIPERBAIKI");
        const hasRejectedDoc = payload.documentReviews.some((d) => d.status === "PERLU DIPERBAIKI");

        if (payload.decision === "APPROVE") {
            if (hasRejectedField || hasRejectedDoc) {
                throw new AppError(
                    "Berkas tidak dapat divalidasi karena masih ada item yang perlu diperbaiki",
                    422
                );
            }

            await prisma.$transaction(async (tx) => {
                await tx.application.update({
                    where: { id },
                    data: {
                        status: ApplicationStatus.TERVALIDASI,
                        assignedOpdukId: userId,
                        generalRevisionNote: null,
                    },
                });

                for (const doc of payload.documentReviews) {
                    await tx.applicationDocument.updateMany({
                        where: { id: doc.documentId, applicationId: id },
                        data: {
                            verificationStatus: DocumentVerificationStatus.SESUAI,
                            revisionNote: null,
                        },
                    });
                }

                await tx.applicationStatusLog.create({
                    data: {
                        applicationId: id,
                        fromStatus: app.status,
                        toStatus: ApplicationStatus.TERVALIDASI,
                        actorUserId: userId,
                        note: "Berkas divalidasi oleh Operator Dukcapil",
                    },
                });
            });

            return {
                message: "Berkas berhasil divalidasi dan masuk pada halaman berkas SIAK",
                data: { id, status: ApplicationStatus.TERVALIDASI },
            };
        }

        // Decision === "RETURN"
        const validationErrors: Record<string, string[]> = {};
        payload.fieldReviews.forEach((item, index) => {
            if (item.status === "PERLU DIPERBAIKI" && (!item.note || item.note.trim() === "")) {
                validationErrors[`fieldReviews[${index}].note`] = ["Catatan revisi wajib diisi"];
            }
        });
        payload.documentReviews.forEach((item, index) => {
            if (item.status === "PERLU DIPERBAIKI" && (!item.note || item.note.trim() === "")) {
                validationErrors[`documentReviews[${index}].note`] = ["Catatan revisi wajib diisi"];
            }
        });

        const hasGeneralNote = Boolean(payload.generalNote && payload.generalNote.trim().length > 0);
        if (!hasRejectedField && !hasRejectedDoc && !hasGeneralNote) {
            validationErrors.generalNote = [
                "Mohon isi catatan revisi dengan lengkap sebelum mengajukan pengembalian berkas ini",
            ];
        }

        if (Object.keys(validationErrors).length > 0) {
            throw new AppError("Validasi catatan revisi gagal", 400, validationErrors);
        }

        const fieldLabelMap = new Map(app.service.formFields.map((f) => [f.fieldKey, f.fieldLabel]));

        await prisma.$transaction(async (tx) => {
            await tx.application.update({
                where: { id },
                data: {
                    status: ApplicationStatus.PERLU_REVISI,
                    revisionSource: RevisionSource.VERIFIKASI_DUKCAPIL,
                    assignedOpdukId: userId,
                    generalRevisionNote: payload.generalNote ?? null,
                },
            });

            if (payload.fieldReviews.length > 0) {
                await tx.applicationFieldRevision.createMany({
                    data: payload.fieldReviews.map((f) => ({
                        applicationId: id,
                        fieldKey: f.fieldKey,
                        fieldLabel: fieldLabelMap.get(f.fieldKey) ?? f.fieldKey,
                        status:
                            f.status === "PERLU DIPERBAIKI"
                                ? FieldRevisionStatus.PERLU_DIPERBAIKI
                                : FieldRevisionStatus.SESUAI,
                        revisionNote: f.note ?? null,
                        createdBy: userId,
                    })),
                });
            }

            for (const doc of payload.documentReviews) {
                await tx.applicationDocument.updateMany({
                    where: { id: doc.documentId, applicationId: id },
                    data: {
                        verificationStatus:
                            doc.status === "PERLU DIPERBAIKI"
                                ? DocumentVerificationStatus.PERLU_DIPERBAIKI
                                : DocumentVerificationStatus.SESUAI,
                        revisionNote: doc.note ?? null,
                    },
                });
            }

            await tx.applicationStatusLog.create({
                data: {
                    applicationId: id,
                    fromStatus: app.status,
                    toStatus: ApplicationStatus.PERLU_REVISI,
                    actorUserId: userId,
                    note: payload.generalNote ?? "Berkas dikembalikan untuk revisi",
                },
            });
        });

        return {
            message: "Dokumen berhasil diajukan revisi ke bagian operator desa dan tracking masyarakat",
            data: { id, status: ApplicationStatus.PERLU_REVISI },
        };
    }

    // 5.3 GET /api/v1/opduk/documents/:docId/preview
    public static async previewDocument(
        userId: string,
        docId: string,
        meta: { ipAddress?: string; userAgent?: string }
    ) {
        const villageIds = await getAssignedVillageIds(userId);
        const doc = await prisma.applicationDocument.findUnique({
            where: { id: docId },
            include: { application: { select: { id: true, villageId: true, ticketNumber: true } } },
        });

        if (!doc) {
            throw new AppError("Dokumen tidak ditemukan", 404);
        }

        if (!villageIds.includes(doc.application.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }

        await prisma.$transaction([
            prisma.documentPrintLog.create({
                data: {
                    applicationId: doc.applicationId,
                    documentId: doc.id,
                    userId,
                    actionType: DocumentActionType.PREVIEW,
                    ipAddress: meta.ipAddress ?? null,
                },
            }),
            prisma.auditLog.create({
                data: {
                    userId,
                    actionCategory: "PRATINJAU_DOKUMEN",
                    moduleName: "OPERATOR_DUKCAPIL",
                    referenceNumber: doc.application.ticketNumber,
                    riskLevel: AuditRiskLevel.NORMAL,
                    isSuccess: true,
                    description: `Operator Dukcapil melihat pratinjau dokumen ${doc.fileName}`,
                    ipAddress: meta.ipAddress ?? null,
                    userAgent: meta.userAgent ?? null,
                },
            }),
        ]);

        return {
            url: doc.filePath,
            mimeType: doc.mimeType,
            expiresIn: 120,
        };
    }

    // 5.3 GET /api/v1/opduk/documents/:docId/download
    public static async getDocumentForDownload(
        userId: string,
        docId: string,
        meta: { ipAddress?: string; userAgent?: string }
    ) {
        const villageIds = await getAssignedVillageIds(userId);
        const doc = await prisma.applicationDocument.findUnique({
            where: { id: docId },
            include: { application: { select: { id: true, villageId: true, ticketNumber: true } } },
        });

        if (!doc) {
            throw new AppError("Dokumen tidak ditemukan", 404);
        }

        if (!villageIds.includes(doc.application.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }

        const resolvedPath = path.resolve(doc.filePath);
        if (!fs.existsSync(resolvedPath)) {
            throw new AppError("Berkas fisik dokumen belum tersedia di server", 404);
        }

        await prisma.$transaction([
            prisma.documentPrintLog.create({
                data: {
                    applicationId: doc.applicationId,
                    documentId: doc.id,
                    userId,
                    actionType: DocumentActionType.DOWNLOAD,
                    ipAddress: meta.ipAddress ?? null,
                },
            }),
            prisma.auditLog.create({
                data: {
                    userId,
                    actionCategory: "UNDUH_DOKUMEN",
                    moduleName: "OPERATOR_DUKCAPIL",
                    referenceNumber: doc.application.ticketNumber,
                    riskLevel: AuditRiskLevel.NORMAL,
                    isSuccess: true,
                    description: `Operator Dukcapil mengunduh dokumen ${doc.fileName}`,
                    ipAddress: meta.ipAddress ?? null,
                    userAgent: meta.userAgent ?? null,
                },
            }),
        ]);

        return {
            filePath: resolvedPath,
            fileName: doc.fileName,
        };
    }

    // 5.4 GET /api/v1/opduk/applications/revisions
    public static async listRevisions(
        userId: string,
        params: {
            search?: string;
            villageId?: string;
            serviceId?: string;
            dateFrom?: string;
            dateTo?: string;
            page: number;
            limit: number;
        }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);
        const where = buildListWhere(villageIds, REVISION_STATUSES, {
            ...(params.search ? { search: params.search } : {}),
            ...(serviceIds ? { serviceIds } : {}),
            ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
            ...(params.dateTo ? { dateTo: params.dateTo } : {}),
        });

        const skip = (params.page - 1) * params.limit;
        const [totalItems, items] = await prisma.$transaction([
            prisma.application.count({ where }),
            prisma.application.findMany({
                where,
                skip,
                take: params.limit,
                orderBy: { updatedAt: "desc" },
                select: {
                    id: true,
                    ticketNumber: true,
                    applicantName: true,
                    applicantNikEncrypted: true,
                    status: true,
                    createdAt: true,
                    updatedAt: true,
                    service: { select: { name: true } },
                    village: { select: { name: true } },
                },
            }),
        ]);

        return {
            data: items.map((item) => ({
                id: item.id,
                ticketNumber: item.ticketNumber,
                applicantName: item.applicantName,
                nik: safeDecrypt(item.applicantNikEncrypted),
                serviceName: item.service.name,
                submittedAt: item.createdAt,
                villageName: item.village.name,
                status: item.status,
                statusLabel: getStatusLabel(item.status),
                returnedAt: item.updatedAt,
            })),
            paging: {
                page: params.page,
                limit: params.limit,
                totalItems,
                totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
            },
        };
    }

    // 5.5 GET /api/v1/opduk/applications/validated
    public static async listValidated(
        userId: string,
        params: {
            search?: string;
            villageId?: string;
            serviceId?: string;
            dateFrom?: string;
            dateTo?: string;
            page: number;
            limit: number;
        }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);
        const where = buildListWhere(villageIds, [ApplicationStatus.TERVALIDASI], {
            ...(params.search ? { search: params.search } : {}),
            ...(serviceIds ? { serviceIds } : {}),
            ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
            ...(params.dateTo ? { dateTo: params.dateTo } : {}),
        });

        const skip = (params.page - 1) * params.limit;
        const [totalItems, items] = await prisma.$transaction([
            prisma.application.count({ where }),
            prisma.application.findMany({
                where,
                skip,
                take: params.limit,
                orderBy: { updatedAt: "desc" },
                select: {
                    id: true,
                    ticketNumber: true,
                    applicantName: true,
                    applicantNikEncrypted: true,
                    serviceId: true,
                    status: true,
                    createdAt: true,
                    service: { select: { name: true } },
                    village: { select: { name: true } },
                },
            }),
        ]);

        return {
            data: items.map((item) => ({
                id: item.id,
                ticketNumber: item.ticketNumber,
                applicantName: item.applicantName,
                nik: safeDecrypt(item.applicantNikEncrypted),
                serviceId: item.serviceId,
                serviceName: item.service.name,
                submittedAt: item.createdAt,
                villageName: item.village.name,
                status: item.status,
                statusLabel: getStatusLabel(item.status),
            })),
            paging: {
                page: params.page,
                limit: params.limit,
                totalItems,
                totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
            },
        };
    }

    // 5.5 POST /api/v1/opduk/applications/:id/process-siak
    public static async processSiak(userId: string, id: string) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            select: { id: true, villageId: true, status: true },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }

        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }

        if (app.status !== ApplicationStatus.TERVALIDASI) {
            throw new AppError("Berkas belum berstatus tervalidasi", 422);
        }

        await prisma.$transaction([
            prisma.application.update({
                where: { id },
                data: {
                    status: ApplicationStatus.DIPROSES_SIAK,
                    assignedOpdukId: userId,
                },
            }),
            prisma.applicationStatusLog.create({
                data: {
                    applicationId: id,
                    fromStatus: app.status,
                    toStatus: ApplicationStatus.DIPROSES_SIAK,
                    actorUserId: userId,
                    note: "Berkas diproses di SIAK",
                },
            }),
        ]);

        return {
            id,
            status: ApplicationStatus.DIPROSES_SIAK,
        };
    }
}