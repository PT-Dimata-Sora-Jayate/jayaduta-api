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
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
    if(!DATE_ONLY_REGEX.test(value)) return false;

    const [yearStr, monthStr, dayStr] = value.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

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
                preference_id: z.uuid("Nilai preferensi notifikasi tidak valid"),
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

export const getApplicationsQueueSchema = z.object({
    body: z.object({}).optional(),
    query: z.object({
        search: z.string().trim().optional(),
        service_id: z.string().trim().optional().refine(
            val => !val || z.uuid().safeParse(val).success,
            "Format id layanan harus UUID"
        ),
        submission_date: z.string().trim().optional().refine(
            val => !val || isValidCalendarDate(val),
            "Format tanggal pengajuan harus YYYY-MM-DD"
        ),
        page: z.coerce.number().int("Halaman harus berupa bilangan bulat").min(1, "Halaman minimal 1").default(1),
        size: z.coerce.number().int("Ukuran halaman harus berupa bilangan bulat").min(1, "Ukuran halaman minimal 1").max(100, "Ukuran halaman maksimal 100").default(15)
    }),
    params: z.object({}).optional()
});

const queryBooleanSchema = z.preprocess((val) => {
    if (typeof val === "boolean") return val;
    if (typeof val === "string") {
        const normalized = val.trim().toLowerCase();
        if (normalized === "true" || normalized === "1") return true;
        if (normalized === "false" || normalized === "0") return false;
    }
    return val;
}, z.boolean());

export const getServiceListSchema = z.object({
    body: z.object({}).optional(),
    query: z.object({
        search: z.string().trim().max(100).optional(),
        parent_only: queryBooleanSchema.default(true),
        page: z.coerce.number().int("Halaman harus berupa bilangan bulat").min(1, "Halaman minimal 1").default(1),
        size: z.coerce.number().int("Ukuran halaman harus berupa bilangan bulat").min(1, "Ukuran halaman minimal 1").max(50, "Ukuran halaman maksimal 50").default(8)
    }),
    params: z.object({}).optional()
});

export const getSubServicesSchema = z.object({
    body: z.object({}).optional(),
    query: z.object({}).optional(),
    params: z.object({
        serviceId: z.uuid("Format ID layanan tidak valid")
    })
});