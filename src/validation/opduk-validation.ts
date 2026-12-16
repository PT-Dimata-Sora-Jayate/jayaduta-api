import { z } from "zod";

export const opdukListQuerySchema = z.object({
    query: z.object({
        search: z.string().trim().max(100).optional(),
        villageId: z.string().uuid("ID desa tidak valid").optional(),
        serviceId: z.string().uuid("ID layanan tidak valid").optional(),
        dateFrom: z.string().datetime({ message: "Format tanggal awal tidak valid" }).optional(),
        dateTo: z.string().datetime({ message: "Format tanggal akhir tidak valid" }).optional(),
        page: z.coerce.number().int().min(1, "Halaman minimal 1").optional(),
        limit: z.coerce.number().int().min(1).max(100, "Limit maksimal 100").optional(),
        sort: z.enum(["asc", "desc"]).optional(),
    }),
});

export const opdukApplicationIdSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID permohonan tidak valid"),
    }),
});

export const opdukDocumentIdSchema = z.object({
    params: z.object({
        docId: z.string().uuid("ID dokumen tidak valid"),
    }),
});

export const opdukReviewSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID permohonan tidak valid"),
    }),
    body: z.object({
        decision: z.enum(["APPROVE", "RETURN"], {
            message: "Keputusan harus APPROVE atau RETURN",
        }),
        fieldReviews: z
            .array(
                z.object({
                    fieldKey: z.string().trim().min(1, "fieldKey wajib diisi"),
                    status: z.enum(["SESUAI", "PERLU DIPERBAIKI"], {
                        message: "Status field harus SESUAI atau PERLU DIPERBAIKI",
                    }),
                    note: z.string().trim().optional(),
                })
            )
            .optional()
            .default([]),
        documentReviews: z
            .array(
                z.object({
                    documentId: z.string().uuid("ID dokumen tidak valid"),
                    status: z.enum(["SESUAI", "PERLU DIPERBAIKI"], {
                        message: "Status dokumen harus SESUAI atau PERLU DIPERBAIKI",
                    }),
                    note: z.string().trim().optional(),
                })
            )
            .optional()
            .default([]),
        generalNote: z.string().trim().optional(),
    }),
});