import {z} from "zod";

const digitsOnlyRegex = /^\d+$/;
const nik16Regex = /^\d{16}$/;

const requiredString = (requiredMsg: string, invalidTypeMsg?: string) =>
    z.string(invalidTypeMsg ?? requiredMsg).trim().min(1, requiredMsg);

export const registerSchema = z.object({
    body: z.object({
        nik: requiredString("NIK wajib diisi", "NIK harus berupa teks")
            .regex(nik16Regex, "NIK harus terdiri dari 16 digit angka")
            .length(16, "NIK harus terdiri dari 16 digit angka"),

        full_name: requiredString("Nama lengkap wajib diisi", "Nama lengkap harus berupa teks")
            .max(150, "Nama lengkap maksimal 150 karakter"),

        kk_number: requiredString("Nomor KK wajib diisi", "Nomor KK harus berupa teks")
            .regex(nik16Regex, "Nomor KK harus terdiri dari 16 digit angka")
            .length(16, "Nomor KK harus terdiri dari 16 digit angka"),

        phone_number: requiredString(
            "Nomor HP/Whatsapp wajib diisi",
            "Nomor HP/Whatsapp harus berupa teks"
        )
            .regex(digitsOnlyRegex, "Nomor HP/Whatsapp hanya boleh berisi angka")
            .min(9, "Nomor HP/Whatsapp minimal 9 digit")
            .max(16, "Nomor HP/Whatsapp maksimal 16 digit"),

        email: z.string("Email harus berupa teks")
            .transform((val) => val.trim().toLowerCase())
            .pipe(z.string().min(1, "Email wajib diisi").pipe(z.email("Format email tidak valid"))),

        username: requiredString("Nama Pengguna wajib diisi", "Nama Pengguna harus berupa teks")
            .min(4, "Nama Pengguna minimal 4 karakter")
            .max(30, "Nama Pengguna maksimal 30 karakter")
            .regex(
                /^[a-zA-Z0-9._-]+$/,
                "Nama Pengguna hanya boleh berisi huruf, angka, titik, underscore, atau strip"
            ),

        password: z.string("Password harus berupa teks")
            .min(1, "Password wajib diisi")
            .min(8, "Password minimal 8 karakter")
            .max(100, "Password maksimal 100 karakter"),

        confirm_password: z.string("Konfirmasi password harus berupa teks")
            .min(1, "Konfirmasi password wajib diisi")
    })
        .refine((data) => data.password === data.confirm_password, {
            message: "Konfirmasi password tidak sesuai dengan password",
            path: ["confirm_password"]
        }),
    query: z.object({}).optional(),
    params: z.object({}).optional()
});

export const loginSchema = z.object({
    identifier: z
        .string("NIK atau Email wajib diisi")
        .transform((val) => val.trim())
        .refine(
            (val) => {
                if (!val) return false
                const isNik = nik16Regex.test(val)
                const isEmail = z.email().safeParse(val.toLowerCase()).success
                return isNik || isEmail
            },
            {
                message: "NIK atau Email tidak valid (masukkan 16 digit NIK atau alamat Email yang benar)"
            }
        ),
    password: z
        .string("Kata sandi wajib diisi")
        .min(1, "Kata sandi wajib diisi"),
    deviceFingerprint: z
        .string("X-Device-Fingerprint wajib diisi")
        .trim()
        .min(1, "X-Device-Fingerprint wajib diisi"),
    deviceInfo: z.string().trim().optional(),
    ipAddress: z.string().trim().optional()
});

export const verifyOtpSchema = z.object({
    otp_code: z
        .number("Kode OTP harus terdiri dari 6 digit angka")
        .int("Kode OTP harus terdiri dari 6 digit angka")
        .min(0, "Kode OTP harus terdiri dari 6 digit angka")
        .max(999999, "Kode OTP harus terdiri dari 6 digit angka")
});

export const forgotPasswordSchema = z.object({
    body: z.object({
        email: z
            .string("Format email tidak valid")
            .trim()
            .transform((val) => val.toLowerCase())
            .refine((val) => z.email().safeParse(val).success, {
                message: "Format email tidak valid"
            })
    })
});

export const verifyResetOtpSchema = z.object({
    body: z.object({
        otp_session_id: z
            .string("Sesi OTP wajib diisi")
            .trim()
            .min(1, "Sesi OTP wajib diisi"),
        otp_code: z
            .number("Kode OTP wajib diisi")
            .int("Kode OTP harus terdiri dari 6 digit angka")
            .min(0, "Kode OTP harus terdiri dari 6 digit angka")
            .max(999999, "Kode OTP harus terdiri dari 6 digit angka")
    })
});

export const resetPasswordSchema = z.object({
    body: z.object({
            reset_token: z
                .string("Token reset kata sandi wajib diisi")
                .trim()
                .min(1, "Token reset kata sandi wajib diisi"),
            new_password: z.string("Kata sandi baru wajib diisi"),
            confirm_password: z.string("Konfirmasi kata sandi wajib diisi")
        })
        .superRefine((data, ctx) => {
            if (data.new_password.trim().length === 0) {
                ctx.addIssue({
                    code: "custom",
                    path: ["new_password"],
                    message: "Kata sandi baru wajib diisi"
                });
            }

            if (data.new_password.length < 8 && data.new_password.length > 0) {
                ctx.addIssue({
                    code: "custom",
                    path: ["new_password"],
                    message: "Kata sandi baru harus terdiri minimal 8 karakter"
                });
            }

            if (data.confirm_password !== data.new_password) {
                ctx.addIssue({
                    code: "custom",
                    path: ["confirm_password"],
                    message: "Konfirmasi kata sandi tidak sesuai dengan kata sandi baru"
                });
            }
        })
});

export const operatorLoginSchema = z.object({
    body: z.object({
        username: z.string("Nama Pengguna wajib diisi").trim().min(1, "Nama Pengguna wajib diisi"),
        password: z.string("Kata sandi wajib diisi").min(1, "Kata sandi wajib diisi")
    })
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyResetOtpInput = z.infer<typeof verifyResetOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type OperatorLoginInput = z.infer<typeof operatorLoginSchema>;