import { z } from "zod";

export const opdukCompletedQuerySchema = z.object({
    query: z.object({
        search: z.string().trim().max(100).optional(),
        villageId: z.string().uuid("ID desa tidak valid").optional(),
        serviceId: z.string().uuid("ID layanan tidak valid").optional(),
        completedFrom: z.string().datetime({ message: "Format tanggal awal tidak valid" }).optional(),
        completedTo: z.string().datetime({ message: "Format tanggal akhir tidak valid" }).optional(),
        page: z.coerce.number().int().min(1).optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
});

export const opdukCorrectionQuerySchema = z.object({
    query: z.object({
        search: z.string().trim().max(100).optional(),
        villageId: z.string().uuid("ID desa tidak valid").optional(),
        serviceId: z.string().uuid("ID layanan tidak valid").optional(),
        proposedFrom: z.string().datetime({ message: "Format tanggal awal tidak valid" }).optional(),
        proposedTo: z.string().datetime({ message: "Format tanggal akhir tidak valid" }).optional(),
        page: z.coerce.number().int().min(1).optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
});

export const opdukResultDocParamsSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID permohonan tidak valid"),
        docId: z.string().uuid("ID dokumen tidak valid"),
    }),
});

export const opdukReportQuerySchema = z.object({
    query: z.object({
        period: z.enum(["TODAY", "WEEK", "MONTH", "YEAR"], {
            message: "Periode tidak valid",
        }),
        serviceId: z.string().uuid("ID layanan tidak valid").optional(),
        villageId: z.string().uuid("ID desa tidak valid").optional(),
    }),
});

export const opdukNotificationPrefSchema = z.object({
    body: z.object({
        newApplication: z.boolean({ message: "Nilai harus berupa true atau false" }).optional(),
        validationResult: z.boolean({ message: "Nilai harus berupa true atau false" }).optional(),
        systemUpdate: z.boolean({ message: "Nilai harus berupa true atau false" }).optional(),
    }),
});

export const opdukActivityLogsQuerySchema = z.object({
    query: z.object({
        limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
});