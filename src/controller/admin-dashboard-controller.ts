
import { Request, Response, NextFunction } from "express";
import fs from "fs/promises";
import path from "path";

import {
    getAdminDashboard,
    updateAdminAccount,
    updateNotificationPreference as updateNotificationPreferenceService,
    getAdminUsers,
    getAdminOperators
} from "../service/admin-dashboard-service";

import { prisma } from "../config/prisma";
import { decryptText } from "../util/crypto-helper";
import { AppError } from "../util/app-error";

// ==========================================
// GET ADMIN DASHBOARD
// ==========================================

export async function getAdminDashboardController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const dashboard = await getAdminDashboard();

        return res.status(200).json({
            message: "Data dashboard admin berhasil dimuat",
            data: dashboard,
        });
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// GET ADMIN ACCOUNT SERVICE
// ==========================================

export async function getAdminAccount(userId: string) {
    // 1. Ambil profil admin
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },
        select: {
            id: true,
            fullName: true,
            role: true,
            avatarUrl: true,
            nikEncrypted: true,
            email: true,
            phoneNumber: true,
        },
    });

    if (!user) {
        throw new AppError("Data akun tidak ditemukan", 404);
    }

    // 2. Ambil preferensi notifikasi
    const notificationPreferences = await prisma.$queryRaw<
        Array<{
            preference_id: string;
            code: string;
            title: string;
            is_enabled: boolean;
        }>
    >`
        SELECT
            np.id AS preference_id,
            np.code,
            np.title,
            COALESCE(
                unp.is_enabled,
                np.default_enabled
            ) AS is_enabled
        FROM notification_preferences np
        LEFT JOIN user_notification_preferences unp
            ON unp.preference_id = np.id
            AND unp.user_id = ${userId}::uuid
        WHERE np.is_active = TRUE
          AND np.target_role::text IN ('ALL', 'ADMIN')
        ORDER BY np.sort_order ASC, np.created_at ASC
    `;

    // 3. Ambil riwayat aktivitas admin
    const activityLogs = await prisma.$queryRaw<
        Array<{
            id: string;
            logged_at: string;
            activity: string;
            description: string;
        }>
    >`
        SELECT
            id::text AS id,
            TO_CHAR(
                created_at AT TIME ZONE 'Asia/Makassar',
                'YYYY-MM-DD"T"HH24:MI:SS'
            ) || '+08:00' AS logged_at,
            action_category AS activity,
            description
        FROM audit_logs
        WHERE user_id = ${userId}::uuid
        ORDER BY created_at DESC
        LIMIT 10
    `;

    return {
        profile: {
            id: user.id,
            full_name: user.fullName,
            role: user.role === "ADMIN_SISTEM"
                ? "Admin"
                : user.role,
            avatar_url: user.avatarUrl,
            nik: user.nikEncrypted
                ? decryptText(user.nikEncrypted)
                : null,
            email: user.email,
            phone_number: user.phoneNumber,
        },

        notification_preferences: notificationPreferences,

        activity_logs: activityLogs,
    };
}

// ==========================================
// GET ADMIN ACCOUNT CONTROLLER
// ==========================================

export async function getAdminAccountController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const userId = req.user?.userId;

        if (!userId) {
            throw new AppError(
                "Sesi telah berakhir. Silahkan login kembali",
                401
            );
        }

        const account = await getAdminAccount(userId);

        return res.status(200).json({
            message: "Pengaturan akun berhasil dimuat",
            data: account,
        });
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// UPDATE ADMIN ACCOUNT CONTROLLER
// ==========================================

export async function updateAdminAccountController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const userId = req.user?.userId;

        if (!userId) {
            throw new AppError(
                "Sesi telah berakhir. Silahkan login kembali",
                401
            );
        }

        const email = String(req.body.email ?? "")
            .trim()
            .toLowerCase();

        const phoneNumber = String(
            req.body.phone_number ?? ""
        ).trim();

        const errors: Record<string, string[]> = {};

        // Validasi email
        if (!email) {
            errors.email = ["Email wajib diisi"];
        } else {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

            if (!emailRegex.test(email)) {
                errors.email = ["Format email tidak valid"];
            }
        }

        // Validasi nomor telepon
        if (!phoneNumber) {
            errors.phone_number = [
                "Nomor telepon wajib diisi",
            ];
        } else {
            const phoneRegex = /^\+?[0-9][0-9\s-]{7,18}$/;

            if (!phoneRegex.test(phoneNumber)) {
                errors.phone_number = [
                    "Format nomor telepon tidak valid",
                ];
            }
        }

        // Kembalikan seluruh error validasi
        if (Object.keys(errors).length > 0) {
            throw new AppError(
                JSON.stringify(errors),
                400
            );
        }

        const result = await updateAdminAccount({
            userId,
            email,
            phoneNumber,
            avatar: req.file,
        });

        return res.status(200).json({
            message: "Perubahan profil berhasil disimpan",
            data: result,
        });

    } catch (error) {
        // Hapus file avatar jika proses update gagal
        if (req.file?.filename) {
            const filePath = path.join(
                process.cwd(),
                "public",
                "uploads",
                "avatars",
                req.file.filename
            );

            await fs.unlink(filePath).catch(() => undefined);
        }

        return next(error);
    }
}

// ==========================================
// UPDATE NOTIFICATION PREFERENCE CONTROLLER
// ==========================================

export async function updateNotificationPreferenceController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const userId = req.user?.userId;

        if (!userId) {
            throw new AppError(
                "Sesi telah berakhir. Silahkan login kembali",
                401
            );
        }

        // Validasi request body
        const preferences = req.body?.preferences;

        const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

        if (
            !preferences ||
            typeof preferences !== "object" ||
            Array.isArray(preferences) ||
            typeof preferences.preference_id !== "string" ||
            !uuidRegex.test(preferences.preference_id) ||
            typeof preferences.is_enabled !== "boolean"
        ) {
            return res.status(400).json({
                errors: {
                    preferences: [
                        "Nilai preferensi notifikasi tidak valid",
                    ],
                },
            });
        }

        const data = await updateNotificationPreferenceService({
            userId,
            preferenceId: preferences.preference_id,
            isEnabled: preferences.is_enabled,
        });

        return res.status(200).json({
            message: "Preferensi notifikasi berhasil diperbarui",
            data,
        });

    } catch (error) {
        return next(error);
    }
}
export async function getAdminUsersController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        // ==========================================
        // GET QUERY PARAMETERS
        // ==========================================

        const search = String(req.query.search ?? "").trim();

        const villageId = String(
            req.query.village_id ?? ""
        ).trim();

        const status = String(
            req.query.status ?? ""
        ).trim();

        const page = Number(req.query.page ?? 1);
        const size = Number(req.query.size ?? 10);

        // ==========================================
        // VALIDATION
        // ==========================================

        const errors: Record<string, string[]> = {};

        // Validasi search
        if (search.length > 150) {
            errors.search = [
                "Pencarian maksimal 150 karakter",
            ];
        }

        // Validasi village_id
        const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

        if (villageId && !uuidRegex.test(villageId)) {
            errors.village_id = [
                "ID desa tidak valid",
            ];
        }

        // Validasi status
        if (
            status &&
            !["Aktif", "Nonaktif"].includes(status)
        ) {
            errors.status = [
                "Status harus Aktif atau Nonaktif",
            ];
        }

        // Validasi page
        if (
            !Number.isInteger(page) ||
            page < 1
        ) {
            errors.page = [
                "Halaman harus berupa integer minimal 1",
            ];
        }

        // Validasi size
        if (
            !Number.isInteger(size) ||
            size < 1 ||
            size > 100
        ) {
            errors.size = [
                "Ukuran halaman harus antara 1 sampai 100",
            ];
        }

        if (Object.keys(errors).length > 0) {
            throw new AppError(
                JSON.stringify(errors),
                400
            );
        }

        // ==========================================
        // CALL SERVICE
        // ==========================================

        const result = await getAdminUsers({
            ...(search ? { search } : {}),
            ...(villageId ? { villageId } : {}),
            ...(status
                ? { status: status as "Aktif" | "Nonaktif" }
                : {}),
            page,
            size,
        });

        // ==========================================
        // RESPONSE
        // ==========================================

        return res.status(200).json({
            message: "Daftar pengguna berhasil dimuat",
            data: result.data,
            paging: result.paging,
        });

    } catch (error) {
        return next(error);
    }
}

export async function getAdminOperatorsController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const search =
            typeof req.query.search === "string"
                ? req.query.search
                : undefined;

        const role =
            typeof req.query.role === "string"
                ? req.query.role
                : undefined;

        const villageId =
            typeof req.query.village_id === "string"
                ? req.query.village_id
                : undefined;

        const page = Math.max(
            1,
            Number(req.query.page) || 1
        );

        const size = Math.max(
            1,
            Number(req.query.size) || 10
        );

        const operatorRole =
            role === "Operator Desa" || role === "Operator Dukcapil"
                ? role
                : undefined;

        const result = await getAdminOperators({
            ...(search !== undefined ? { search } : {}),
            ...(operatorRole !== undefined
                ? { role: operatorRole }
                : {}),
            ...(villageId !== undefined ? { villageId } : {}),
            page,
            size,
        });

        return res.status(200).json({
            message: "Daftar operator berhasil dimuat",
            data: result.data,
            paging: result.paging,
        });
    } catch (error) {
        next(error);
    }
}