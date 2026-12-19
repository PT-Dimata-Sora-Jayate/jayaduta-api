import {z} from "zod";

const requiredStringError = (label: string) => ({
    error: (issue: { input?: unknown }) =>
        issue.input === undefined
            ? `${label} wajib diisi`
            : `Format ${label.toLowerCase()} tidak valid`,
});

const avatarFileSchema = z.object({
    fieldname: z.string(),
    originalname: z.string(),
    mimetype: z.string(),
    size: z.number().nonnegative(),
    path: z.string().optional(),
    filename: z.string().optional()
}).refine(
    file => {
        const mime = file.mimetype.toLowerCase();
        const lowerName = file.originalname.toLowerCase();
        return (
            ["image/jpeg", "image/jpg", "image/png"].includes(mime) && /\.(jpe?g|png)$/i.test(lowerName)
        );
    },{
        message: "Format foto profil harus berupa JPG, JPEG, atau PNG"
    }
).nullable().optional();

const JWT_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export const updateAccountProfileSchema = z.object({
    body: z.object({
        email: z.string(requiredStringError("Email")).trim()
            .min(1, "Email wajib diisi").pipe(z.email({ error: "Format email tidak valid" })),
        phone_number: z.string(requiredStringError("Nomor telepon")).trim().min(1, "Nomor telepon wajib diisi"),
        avatar: avatarFileSchema,
        deviceFingerprint: z.string().optional(),
        deviceInfo: z.string().optional(),
        ipAddress: z.string().optional()
    }),
    query: z.object({}).optional(),
    params: z.object({}).optional()
});

export const updateNotificationPreferencesSchema = z.object({
    body: z.object({
        preferences: z.object(
            {
                preference_id: z.string().uuid("Nilai preferensi notifikasi tidak valid"),
                is_enabled: z.boolean()
            },
            {
                error: "Nilai preferensi notifikasi tidak valid"
            }
        )
    }),
    query: z.object({}).optional(),
    params: z.object({}).optional()
});

export const logoutVillageOperatorSchema = z.object({
    body: z.object({
        refresh_token: z.string().trim().regex(JWT_REGEX, "Format refresh token tidak valid").optional()
    }).optional(),
    query: z.object({}).optional(),
    params: z.object({}).optional()
});