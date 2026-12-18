import { z } from "zod";

const UI_STATUS_VALUES = [
    "DIPROSES_DESA",
    "PENDING",
    "DIREVISI",
    "DIPROSES_DUKCAPIL",
    "SELESAI",
] as const;

export const citizenPaginationSchema = z.object({
    query: z.object({
        page: z.coerce
            .number({ message: "Halaman harus berupa angka" })
            .int()
            .min(1, "Halaman minimal 1")
            .optional(),
        limit: z.coerce
            .number({ message: "Limit harus berupa angka" })
            .int()
            .min(1, "Limit minimal 1")
            .max(100, "Limit maksimal 100")
            .optional(),
    }),
});

export const listCitizenApplicationsSchema = z.object({
    query: z.object({
        uiStatus: z
            .string()
            .trim()
            .optional()
            .refine(
                (val) => !val || (UI_STATUS_VALUES as readonly string[]).includes(val),
                "Status tidak valid"
            ),
        page: z.coerce
            .number({ message: "Halaman harus berupa angka" })
            .int()
            .min(1, "Halaman minimal 1")
            .optional(),
        limit: z.coerce
            .number({ message: "Limit harus berupa angka" })
            .int()
            .min(1, "Limit minimal 1")
            .max(100, "Limit maksimal 100")
            .optional(),
    }),
});

export const citizenApplicationIdSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID permohonan tidak valid"),
    }),
});

export const citizenDocumentIdSchema = z.object({
    params: z.object({
        docId: z.string().uuid("ID dokumen tidak valid"),
    }),
});

export const submitCitizenReviewSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID permohonan tidak valid"),
    }),
    body: z.object({
        rating: z
            .number({ message: "Rating wajib dipilih" })
            .int("Rating harus berupa bilangan bulat")
            .min(1, "Rating minimal 1")
            .max(5, "Rating maksimal 5"),
        feedbackNote: z.string().trim().max(1000, "Masukan maksimal 1000 karakter").optional(),
        externalFormConfirmed: z.boolean().optional(),
    }),
});