import { z } from "zod";

const uuidOrNullSchema = z
    .string()
    .refine(
        (val) => val === "null" || z.string().uuid().safeParse(val).success,
        "ID layanan tidak valid"
    );

export const listServicesSchema = z.object({
    query: z.object({
        parentId: uuidOrNullSchema.optional(),
        active: z
            .enum(["true", "false"], { message: "Nilai active harus true atau false" })
            .optional(),
        search: z.string().trim().max(100).optional(),
    }),
});

export const serviceDetailSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID layanan tidak valid"),
    }),
});

export const listAnnouncementsSchema = z.object({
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
        search: z.string().trim().max(100).optional(),
    }),
});

export const announcementDetailSchema = z.object({
    params: z.object({
        id: z.string().uuid("ID info tidak valid"),
    }),
});