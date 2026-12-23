
import { z } from "zod";

const uuidSchema = z.string().uuid("ID tidak valid");

export const villageIdSchema = z.object({
    id: uuidSchema
});

export const villageQuerySchema = z.object({
    district_id: uuidSchema.optional(),
    search: z.string().trim().optional()
});

export const createVillageSchema = z.object({
    district_id: uuidSchema,
    code: z.string()
        .trim()
        .min(1, "Kode desa wajib diisi")
        .max(20, "Kode desa maksimal 20 karakter"),

    name: z.string()
        .trim()
        .min(1, "Nama desa wajib diisi")
        .max(100, "Nama desa maksimal 100 karakter")
});

export const updateVillageSchema = z.object({
    district_id: uuidSchema,
    code: z.string()
        .trim()
        .min(1, "Kode desa wajib diisi")
        .max(20, "Kode desa maksimal 20 karakter"),

    name: z.string()
        .trim()
        .min(1, "Nama desa wajib diisi")
        .max(100, "Nama desa maksimal 100 karakter")
});

export type VillageQueryInput = z.infer<
    typeof villageQuerySchema
>;

export type CreateVillageInput = z.infer<
    typeof createVillageSchema
>;

export type UpdateVillageInput = z.infer<
    typeof updateVillageSchema
>;
