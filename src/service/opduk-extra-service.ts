import {
    ApplicationStatus,
    AuditRiskLevel,
    DocumentCategory,
    NotificationTargetRole,
    PrintStatus,
    Prisma,
} from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import { decryptText, hashNik } from "../util/crypto-helper";

const CORRECTION_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.BELUM_DIPROSES_USULAN_PERBAIKAN,
    ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN,
    ApplicationStatus.MENUNGGU_PERBAIKAN,
];

const PROCESSED_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.BELUM_DIPROSES,
    ApplicationStatus.DIPROSES_DUKCAPIL,
    ApplicationStatus.TERVALIDASI,
    ApplicationStatus.DIPROSES_SIAK,
];

const COMPLETED_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.SELESAI,
    ApplicationStatus.DOKUMEN_SELESAI,
];

const NEEDS_REVISION_STATUSES: ApplicationStatus[] = [
    ApplicationStatus.PERLU_REVISI,
    ApplicationStatus.MENUNGGU_REVISI,
    ApplicationStatus.MENUNGGU_PERBAIKAN,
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

function getWitaDateRange(period: "TODAY" | "WEEK" | "MONTH" | "YEAR"): { start: Date; end: Date } {
    const now = new Date();
    const witaOffsetMs = 8 * 60 * 60 * 1000;
    const witaNow = new Date(now.getTime() + witaOffsetMs);

    const year = witaNow.getUTCFullYear();
    const month = witaNow.getUTCMonth();
    const day = witaNow.getUTCDate();

    let startWita: Date;
    if (period === "TODAY") {
        startWita = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
    } else if (period === "WEEK") {
        const dayOfWeek = witaNow.getUTCDay();
        const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        startWita = new Date(Date.UTC(year, month, day - diffToMonday, 0, 0, 0, 0));
    } else if (period === "MONTH") {
        startWita = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
    } else {
        startWita = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    }

    const endWita = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));

    return {
        start: new Date(startWita.getTime() - witaOffsetMs),
        end: new Date(endWita.getTime() - witaOffsetMs),
    };
}

function generateArchiveNumber(): string {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const rand = String(Math.floor(1000 + Math.random() * 9000));
    return `5102-ARS-${dd}${mm}${yyyy}-${rand}`;
}

export class OpdukExtraService {
    // 5.6 GET /api/v1/opduk/applications/siak
    public static async listSiak(
        userId: string,
        params: { search?: string; villageId?: string; serviceId?: string; page: number; limit: number }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);

        const where: Prisma.ApplicationWhereInput = {
            villageId: { in: villageIds },
            status: ApplicationStatus.DIPROSES_SIAK,
        };
        if (serviceIds) where.serviceId = { in: serviceIds };
        if (params.search) {
            const or: Prisma.ApplicationWhereInput[] = [
                { applicantName: { contains: params.search, mode: "insensitive" } },
                { ticketNumber: { contains: params.search, mode: "insensitive" } },
            ];
            if (/^\d{16}$/.test(params.search)) {
                or.push({ applicantNikHash: hashNik(params.search) });
            }
            where.OR = or;
        }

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
                    documents: {
                        where: {
                            documentCategory: DocumentCategory.HASIL_LAYANAN,
                            isLatest: true,
                        },
                        select: { id: true },
                    },
                },
            }),
        ]);

        return {
            data: items.map((item) => {
                const resultDocumentCount = item.documents.length;
                return {
                    id: item.id,
                    ticketNumber: item.ticketNumber,
                    applicantName: item.applicantName,
                    nik: safeDecrypt(item.applicantNikEncrypted),
                    serviceId: item.serviceId,
                    serviceName: item.service.name,
                    submittedAt: item.createdAt,
                    villageName: item.village.name,
                    status: item.status,
                    statusLabel: "Diproses SIAK",
                    resultDocumentCount,
                    canForward: resultDocumentCount > 0,
                };
            }),
            paging: {
                page: params.page,
                limit: params.limit,
                totalItems,
                totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
            },
        };
    }

    // 5.6 GET /api/v1/opduk/applications/:id/result-documents
    public static async getResultDocuments(userId: string, id: string) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            select: {
                id: true,
                ticketNumber: true,
                applicantName: true,
                applicantNikEncrypted: true,
                villageId: true,
                createdAt: true,
                completedAt: true,
                service: { select: { name: true } },
                village: { select: { name: true } },
                documents: {
                    where: {
                        documentCategory: DocumentCategory.HASIL_LAYANAN,
                        isLatest: true,
                    },
                    orderBy: { createdAt: "asc" },
                    select: {
                        id: true,
                        documentTitle: true,
                        fileName: true,
                        fileSizeBytes: true,
                        createdAt: true,
                    },
                },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }
        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }

        const slots =
            app.documents.length > 0
                ? app.documents.map((doc) => ({
                      slotKey: doc.documentTitle.toUpperCase().replace(/\s+/g, "_"),
                      label: doc.documentTitle,
                      isRequired: true,
                      document: {
                          id: doc.id,
                          fileName: doc.fileName,
                          sizeBytes: doc.fileSizeBytes,
                          uploadedAt: doc.createdAt,
                      },
                  }))
                : [
                      {
                          slotKey: app.service.name.toUpperCase().replace(/\s+/g, "_"),
                          label: app.service.name,
                          isRequired: true,
                          document: null,
                      },
                  ];

        return {
            application: {
                id: app.id,
                ticketNumber: app.ticketNumber,
                applicantName: app.applicantName,
                nik: safeDecrypt(app.applicantNikEncrypted),
                serviceName: app.service.name,
                submittedAt: app.createdAt,
                completedAt: app.completedAt,
                villageName: app.village.name,
            },
            slots,
        };
    }

    // 5.6 POST /api/v1/opduk/applications/:id/result-documents
    public static async uploadResultDocument(
        userId: string,
        id: string,
        slotKey: string | undefined,
        file: Express.Multer.File | undefined
    ) {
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
        if (app.status !== ApplicationStatus.DIPROSES_SIAK) {
            throw new AppError(
                "Dokumen hasil hanya bisa diunggah untuk berkas yang sedang diproses SIAK",
                422
            );
        }

        const errors: Record<string, string[]> = {};
        if (!slotKey || slotKey.trim() === "") {
            errors.slotKey = ["Slot dokumen wajib dipilih"];
        }
        if (!file) {
            errors.file = ["File dokumen wajib diunggah"];
        }
        if (Object.keys(errors).length > 0) {
            throw new AppError("Validasi unggah dokumen gagal", 400, errors);
        }

        const cleanTitle = slotKey!.trim();
        const doc = await prisma.applicationDocument.create({
            data: {
                applicationId: id,
                documentCategory: DocumentCategory.HASIL_LAYANAN,
                documentTitle: cleanTitle,
                fileName: file!.originalname,
                filePath: file!.path,
                mimeType: file!.mimetype,
                fileSizeBytes: file!.size,
                isLatest: true,
                uploadedBy: userId,
            },
        });

        return {
            documentId: doc.id,
            slotKey: cleanTitle,
            fileName: doc.fileName,
            sizeBytes: doc.fileSizeBytes,
        };
    }

    // 5.6 PUT /api/v1/opduk/applications/:id/result-documents/:docId
    public static async replaceResultDocument(
        userId: string,
        id: string,
        docId: string,
        file: Express.Multer.File | undefined
    ) {
        const villageIds = await getAssignedVillageIds(userId);
        const existing = await prisma.applicationDocument.findFirst({
            where: {
                id: docId,
                applicationId: id,
                documentCategory: DocumentCategory.HASIL_LAYANAN,
            },
            include: {
                application: { select: { villageId: true, status: true } },
            },
        });

        if (!existing) {
            throw new AppError("Dokumen tidak ditemukan", 404);
        }
        if (!villageIds.includes(existing.application.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }
        if (existing.application.status !== ApplicationStatus.DIPROSES_SIAK) {
            throw new AppError(
                "Dokumen hasil hanya bisa diganti untuk berkas yang sedang diproses SIAK",
                422
            );
        }
        if (!file) {
            throw new AppError("Validasi gagal", 400, {
                file: ["File dokumen wajib diunggah"],
            });
        }

        const newDoc = await prisma.$transaction(async (tx) => {
            await tx.applicationDocument.update({
                where: { id: existing.id },
                data: { isLatest: false },
            });

            return tx.applicationDocument.create({
                data: {
                    applicationId: id,
                    documentCategory: DocumentCategory.HASIL_LAYANAN,
                    documentTitle: existing.documentTitle,
                    fileName: file.originalname,
                    filePath: file.path,
                    mimeType: file.mimetype,
                    fileSizeBytes: file.size,
                    isLatest: true,
                    uploadedBy: userId,
                },
            });
        });

        return {
            documentId: newDoc.id,
            slotKey: newDoc.documentTitle,
            fileName: newDoc.fileName,
            sizeBytes: newDoc.fileSizeBytes,
        };
    }

    // 5.6 POST /api/v1/opduk/applications/:id/forward
    public static async forwardApplication(userId: string, id: string) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            select: {
                id: true,
                villageId: true,
                status: true,
                archiveRegisterNumber: true,
                documents: {
                    where: {
                        documentCategory: DocumentCategory.HASIL_LAYANAN,
                        isLatest: true,
                    },
                    select: { id: true },
                },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }
        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }
        if (app.status !== ApplicationStatus.DIPROSES_SIAK) {
            throw new AppError("Berkas belum berstatus diproses SIAK", 422);
        }
        if (app.documents.length === 0) {
            throw new AppError(
                "Mohon upload dokumen selesai untuk bisa meneruskannya ke operator desa",
                422
            );
        }

        const archiveRegisterNumber = app.archiveRegisterNumber ?? generateArchiveNumber();
        const now = new Date();

        await prisma.$transaction([
            prisma.application.update({
                where: { id },
                data: {
                    status: ApplicationStatus.SELESAI,
                    printStatus: PrintStatus.BELUM_CETAK,
                    archiveRegisterNumber,
                    completedAt: now,
                },
            }),
            prisma.applicationStatusLog.create({
                data: {
                    applicationId: id,
                    fromStatus: app.status,
                    toStatus: ApplicationStatus.SELESAI,
                    actorUserId: userId,
                    note: "Dokumen hasil diteruskan ke Operator Desa dan Masyarakat",
                },
            }),
        ]);

        return {
            id,
            status: ApplicationStatus.SELESAI,
            printStatus: PrintStatus.BELUM_CETAK,
            archiveRegisterNumber,
        };
    }

    // 5.7 GET /api/v1/opduk/applications/completed
    public static async listCompleted(
        userId: string,
        params: {
            search?: string;
            villageId?: string;
            serviceId?: string;
            completedFrom?: string;
            completedTo?: string;
            page: number;
            limit: number;
        }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);

        const where: Prisma.ApplicationWhereInput = {
            villageId: { in: villageIds },
            status: ApplicationStatus.SELESAI,
        };
        if (serviceIds) where.serviceId = { in: serviceIds };
        if (params.completedFrom || params.completedTo) {
            where.completedAt = {
                ...(params.completedFrom ? { gte: new Date(params.completedFrom) } : {}),
                ...(params.completedTo ? { lte: new Date(params.completedTo) } : {}),
            };
        }
        if (params.search) {
            const or: Prisma.ApplicationWhereInput[] = [
                { applicantName: { contains: params.search, mode: "insensitive" } },
                { ticketNumber: { contains: params.search, mode: "insensitive" } },
            ];
            if (/^\d{16}$/.test(params.search)) {
                or.push({ applicantNikHash: hashNik(params.search) });
            }
            where.OR = or;
        }

        const skip = (params.page - 1) * params.limit;
        const [totalItems, items] = await prisma.$transaction([
            prisma.application.count({ where }),
            prisma.application.findMany({
                where,
                skip,
                take: params.limit,
                orderBy: { completedAt: "desc" },
                select: {
                    id: true,
                    ticketNumber: true,
                    applicantName: true,
                    applicantNikEncrypted: true,
                    status: true,
                    createdAt: true,
                    completedAt: true,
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
                completedAt: item.completedAt,
                villageName: item.village.name,
                status: item.status,
                statusLabel: "Selesai",
            })),
            paging: {
                page: params.page,
                limit: params.limit,
                totalItems,
                totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
            },
        };
    }

    // 5.8 GET /api/v1/opduk/correction-proposals
    public static async listCorrectionProposals(
        userId: string,
        params: {
            search?: string;
            villageId?: string;
            serviceId?: string;
            proposedFrom?: string;
            proposedTo?: string;
            page: number;
            limit: number;
        }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);

        const where: Prisma.ApplicationWhereInput = {
            villageId: { in: villageIds },
            status: { in: CORRECTION_STATUSES },
        };
        if (serviceIds) where.serviceId = { in: serviceIds };
        if (params.proposedFrom || params.proposedTo) {
            where.updatedAt = {
                ...(params.proposedFrom ? { gte: new Date(params.proposedFrom) } : {}),
                ...(params.proposedTo ? { lte: new Date(params.proposedTo) } : {}),
            };
        }
        if (params.search) {
            const or: Prisma.ApplicationWhereInput[] = [
                { applicantName: { contains: params.search, mode: "insensitive" } },
                { ticketNumber: { contains: params.search, mode: "insensitive" } },
            ];
            if (/^\d{16}$/.test(params.search)) {
                or.push({ applicantNikHash: hashNik(params.search) });
            }
            where.OR = or;
        }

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
                proposedAt: item.updatedAt,
                villageName: item.village.name,
                status: item.status,
                statusLabel: "Menunggu Perbaikan",
            })),
            paging: {
                page: params.page,
                limit: params.limit,
                totalItems,
                totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
            },
        };
    }

    // 5.8 GET /api/v1/opduk/applications/:id/correction
    public static async getCorrectionDetail(userId: string, id: string) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            include: {
                service: {
                    include: { formFields: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
                },
                village: { include: { district: true } },
                documents: {
                    where: { documentCategory: DocumentCategory.PERSYARATAN, isLatest: true },
                    include: { requirement: true },
                },
                fieldRevisions: { orderBy: { createdAt: "desc" } },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }
        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }
        if (!CORRECTION_STATUSES.includes(app.status)) {
            throw new AppError("Permohonan ini bukan usulan perbaikan", 422);
        }

        const formData = (app.formData ?? {}) as Record<string, unknown>;
        const revMap = new Map(app.fieldRevisions.map((r) => [r.fieldKey, r]));
        const sectionMap = new Map<string, { title: string; fields: unknown[] }>();

        for (const field of app.service.formFields) {
            if (!sectionMap.has(field.sectionName)) {
                sectionMap.set(field.sectionName, { title: field.sectionName, fields: [] });
            }
            const rev = revMap.get(field.fieldKey);
            sectionMap.get(field.sectionName)!.fields.push({
                fieldKey: field.fieldKey,
                label: field.fieldLabel,
                value: formData[field.fieldKey] ?? null,
                reviewStatus: rev ? rev.status : "SESUAI",
                note: rev?.revisionNote ?? null,
            });
        }

        return {
            id: app.id,
            ticketNumber: app.ticketNumber,
            status: app.status,
            correctionNote: app.generalRevisionNote,
            applicant: {
                name: app.applicantName,
                nik: safeDecrypt(app.applicantNikEncrypted),
                readOnly: true,
            },
            sections: Array.from(sectionMap.values()),
            documents: app.documents.map((d) => ({
                id: d.id,
                requirementCode: d.requirement?.code ?? null,
                label: d.documentTitle,
                fileName: d.fileName,
                mimeType: d.mimeType,
                sizeBytes: d.fileSizeBytes,
                reviewStatus: d.verificationStatus,
                note: d.revisionNote,
            })),
        };
    }

    // 5.8 PUT /api/v1/opduk/applications/:id/correction
    public static async submitCorrection(
        userId: string,
        id: string,
        rawFormData: string | undefined,
        files: Express.Multer.File[]
    ) {
        const villageIds = await getAssignedVillageIds(userId);
        const app = await prisma.application.findUnique({
            where: { id },
            include: {
                documents: {
                    where: { documentCategory: DocumentCategory.PERSYARATAN, isLatest: true },
                    include: { requirement: true },
                },
            },
        });

        if (!app) {
            throw new AppError("Data permohonan tidak ditemukan", 404);
        }
        if (!villageIds.includes(app.villageId)) {
            throw new AppError("Anda tidak memiliki akses ke desa tersebut", 403);
        }
        if (!CORRECTION_STATUSES.includes(app.status)) {
            throw new AppError("Permohonan ini bukan usulan perbaikan", 422);
        }

        let parsedFormData: Record<string, unknown> = {};
        if (rawFormData && rawFormData.trim().length > 0) {
            try {
                const obj = JSON.parse(rawFormData);
                if (obj && typeof obj === "object" && !Array.isArray(obj)) {
                    parsedFormData = obj as Record<string, unknown>;
                } else {
                    throw new Error("invalid");
                }
            } catch {
                throw new AppError("Validasi gagal", 400, {
                    formData: ["Format JSON formData tidak valid"],
                });
            }
        }

        const mergedFormData = {
            ...((app.formData ?? {}) as Record<string, unknown>),
            ...parsedFormData,
        } as Prisma.InputJsonValue;

        await prisma.$transaction(async (tx) => {
            await tx.application.update({
                where: { id },
                data: {
                    formData: mergedFormData,
                    status: ApplicationStatus.TERVALIDASI,
                    assignedOpdukId: userId,
                },
            });

            await tx.applicationFieldRevision.updateMany({
                where: { applicationId: id, isResolved: false },
                data: { isResolved: true },
            });

            for (const file of files) {
                const match = /^documents\[(.+)\]$/.exec(file.fieldname);
                const reqCode = match?.[1];
                if (!reqCode) continue;

                const oldDoc = app.documents.find((d) => d.requirement?.code === reqCode);
                if (oldDoc) {
                    await tx.applicationDocument.update({
                        where: { id: oldDoc.id },
                        data: { isLatest: false },
                    });
                }

                await tx.applicationDocument.create({
                    data: {
                        applicationId: id,
                        requirementId: oldDoc?.requirementId ?? null,
                        documentCategory: DocumentCategory.PERSYARATAN,
                        documentTitle: oldDoc?.documentTitle ?? reqCode,
                        fileName: file.originalname,
                        filePath: file.path,
                        mimeType: file.mimetype,
                        fileSizeBytes: file.size,
                        isLatest: true,
                        uploadedBy: userId,
                    },
                });
            }

            await tx.applicationStatusLog.create({
                data: {
                    applicationId: id,
                    fromStatus: app.status,
                    toStatus: ApplicationStatus.TERVALIDASI,
                    actorUserId: userId,
                    note: "Usulan perbaikan telah diperbaiki dan divalidasi",
                },
            });
        });

        return {
            id,
            status: ApplicationStatus.TERVALIDASI,
        };
    }

    // 5.9 GET /api/v1/opduk/reports
    public static async getReports(
        userId: string,
        params: { period: "TODAY" | "WEEK" | "MONTH" | "YEAR"; serviceId?: string; villageId?: string }
    ) {
        const villageIds = await getAssignedVillageIds(userId, params.villageId);
        const serviceIds = await getServiceIdsWithChildren(params.serviceId);
        const { start, end } = getWitaDateRange(params.period);

        const where: Prisma.ApplicationWhereInput = {
            villageId: { in: villageIds },
            createdAt: { gte: start, lte: end },
            ...(serviceIds ? { serviceId: { in: serviceIds } } : {}),
        };

        const apps = await prisma.application.findMany({
            where,
            select: {
                status: true,
                service: {
                    select: {
                        name: true,
                        parent: { select: { name: true } },
                    },
                },
            },
        });

        let processed = 0;
        let completed = 0;
        let needsRevision = 0;

        const serviceMap = new Map<
            string,
            { serviceName: string; total: number; processed: number; completed: number; needsRevision: number }
        >();

        for (const app of apps) {
            const svcName = app.service.parent?.name ?? app.service.name;
            if (!serviceMap.has(svcName)) {
                serviceMap.set(svcName, {
                    serviceName: svcName,
                    total: 0,
                    processed: 0,
                    completed: 0,
                    needsRevision: 0,
                });
            }
            const entry = serviceMap.get(svcName)!;
            entry.total += 1;

            if (COMPLETED_STATUSES.includes(app.status)) {
                completed += 1;
                entry.completed += 1;
            } else if (NEEDS_REVISION_STATUSES.includes(app.status)) {
                needsRevision += 1;
                entry.needsRevision += 1;
            } else if (PROCESSED_STATUSES.includes(app.status)) {
                processed += 1;
                entry.processed += 1;
            } else {
                processed += 1;
                entry.processed += 1;
            }
        }

        const total = apps.length;
        const recap = Array.from(serviceMap.values());

        return {
            period: params.period,
            rangeStart: start,
            rangeEnd: end,
            summary: { total, processed, completed, needsRevision },
            statusDistribution: [
                { key: "COMPLETED", label: "Selesai", count: completed },
                { key: "PROCESSED", label: "Diproses", count: processed },
                { key: "NEEDS_REVISION", label: "Perlu Perbaikan", count: needsRevision },
            ],
            byService: recap.map((r) => ({ serviceName: r.serviceName, count: r.total })),
            recap,
            recapTotal: { total, processed, completed, needsRevision },
        };
    }

    // 5.9 GET /api/v1/opduk/reports/export
    public static async exportReportsCsv(
        userId: string,
        params: { period: "TODAY" | "WEEK" | "MONTH" | "YEAR"; serviceId?: string; villageId?: string }
    ): Promise<string> {
        const report = await OpdukExtraService.getReports(userId, params);
        const lines: string[] = [
            "Jenis Layanan,Total,Diproses,Selesai,Perlu Perbaikan",
            ...report.recap.map(
                (r) => `"${r.serviceName.replace(/"/g, '""')}",${r.total},${r.processed},${r.completed},${r.needsRevision}`
            ),
            `Total,${report.recapTotal.total},${report.recapTotal.processed},${report.recapTotal.completed},${report.recapTotal.needsRevision}`,
        ];
        return lines.join("\n");
    }

    // 5.10 GET /api/v1/opduk/account
    public static async getAccount(userId: string) {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                fullName: true,
                role: true,
                nikEncrypted: true,
                email: true,
                phoneNumber: true,
                avatarUrl: true,
                assignedVillages: {
                    select: {
                        village: { select: { id: true, name: true } },
                    },
                },
            },
        });

        if (!user) {
            throw new AppError("Data akun tidak ditemukan", 404);
        }

        return {
            id: user.id,
            fullName: user.fullName,
            role: user.role,
            nik: safeDecrypt(user.nikEncrypted),
            email: user.email,
            phoneNumber: user.phoneNumber,
            photoUrl: user.avatarUrl,
            villages: user.assignedVillages.map((v) => v.village),
            lockedFields: ["nik", "role", "villages"],
        };
    }

    // 5.10 PATCH /api/v1/opduk/account
    public static async updateAccount(
        userId: string,
        body: Record<string, unknown>,
        file: Express.Multer.File | undefined,
        meta: { ipAddress?: string; userAgent?: string }
    ) {
        if ("nik" in body || "role" in body || "villages" in body) {
            throw new AppError("NIK, peran, dan wilayah penugasan hanya dapat diubah oleh admin", 403);
        }

        const email = typeof body.email === "string" ? body.email.trim() : undefined;
        const phoneNumber = typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : undefined;

        const fieldErrors: Record<string, string[]> = {};
        if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            fieldErrors.email = ["Format email tidak valid"];
        }
        if (phoneNumber !== undefined && phoneNumber.length < 8) {
            fieldErrors.phoneNumber = ["Nomor telepon tidak valid"];
        }
        if (Object.keys(fieldErrors).length > 0) {
            throw new AppError("Validasi gagal", 400, fieldErrors);
        }

        if (email) {
            const exists = await prisma.user.findFirst({
                where: { email, id: { not: userId } },
                select: { id: true },
            });
            if (exists) throw new AppError("Email sudah digunakan", 409);
        }

        if (phoneNumber) {
            const exists = await prisma.user.findFirst({
                where: { phoneNumber, id: { not: userId } },
                select: { id: true },
            });
            if (exists) throw new AppError("Nomor telepon sudah digunakan", 409);
        }

        const updated = await prisma.user.update({
            where: { id: userId },
            data: {
                ...(email !== undefined ? { email } : {}),
                ...(phoneNumber !== undefined ? { phoneNumber } : {}),
                ...(file ? { avatarUrl: file.path } : {}),
            },
            select: {
                email: true,
                phoneNumber: true,
                avatarUrl: true,
            },
        });

        await prisma.auditLog.create({
            data: {
                userId,
                actionCategory: "Mengubah Profil",
                moduleName: "OPERATOR_DUKCAPIL",
                riskLevel: AuditRiskLevel.NORMAL,
                isSuccess: true,
                description: "Memperbarui informasi akun Operator Dukcapil",
                ipAddress: meta.ipAddress ?? null,
                userAgent: meta.userAgent ?? null,
            },
        });

        return {
            email: updated.email,
            phoneNumber: updated.phoneNumber,
            photoUrl: updated.avatarUrl,
        };
    }

    // 5.10 GET /api/v1/opduk/account/notification-preferences
    public static async getNotificationPreferences(userId: string) {
        const prefs = await prisma.notificationPreference.findMany({
            where: {
                isActive: true,
                targetRole: { in: [NotificationTargetRole.ALL, NotificationTargetRole.OPERATOR_DUKCAPIL] },
            },
            include: {
                userPreferences: { where: { userId } },
            },
        });

        const getVal = (code: string) => {
            const found = prefs.find((p) => p.code === code);
            if (!found) return true;
            return found.userPreferences[0]?.isEnabled ?? found.defaultEnabled;
        };

        return {
            newApplication: getVal("NEW_APPLICATION"),
            validationResult: getVal("VALIDATION_RESULT"),
            systemUpdate: getVal("SYSTEM_UPDATE"),
        };
    }

    // 5.10 PUT /api/v1/opduk/account/notification-preferences
    public static async updateNotificationPreferences(
        userId: string,
        payload: { newApplication?: boolean; validationResult?: boolean; systemUpdate?: boolean }
    ) {
        const codeMap: { code: string; value: boolean | undefined }[] = [
            { code: "NEW_APPLICATION", value: payload.newApplication },
            { code: "VALIDATION_RESULT", value: payload.validationResult },
            { code: "SYSTEM_UPDATE", value: payload.systemUpdate },
        ];

        const masterPrefs = await prisma.notificationPreference.findMany({
            where: { code: { in: codeMap.map((c) => c.code) } },
            select: { id: true, code: true },
        });

        for (const item of codeMap) {
            if (item.value === undefined) continue;
            const master = masterPrefs.find((m) => m.code === item.code);
            if (!master) continue;

            await prisma.userNotificationPreference.upsert({
                where: {
                    userId_preferenceId: { userId, preferenceId: master.id },
                },
                update: { isEnabled: item.value },
                create: { userId, preferenceId: master.id, isEnabled: item.value },
            });
        }

        return OpdukExtraService.getNotificationPreferences(userId);
    }

    // 5.10 GET /api/v1/opduk/account/activity-logs
    public static async getActivityLogs(userId: string, limit: number) {
        const logs = await prisma.auditLog.findMany({
            where: { userId },
            take: limit,
            orderBy: { createdAt: "desc" },
            select: {
                createdAt: true,
                actionCategory: true,
                description: true,
            },
        });

        return logs.map((log) => ({
            at: log.createdAt,
            activity: log.actionCategory,
            description: log.description,
        }));
    }
}