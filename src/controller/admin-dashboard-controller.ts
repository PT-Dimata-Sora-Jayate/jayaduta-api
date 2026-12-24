
import { Request, Response, NextFunction } from "express";
import fs from "fs/promises";
import path from "path";
import { getAdminDashboard, updateAdminAccount } from "../service/admin-dashboard-service";

import { prisma } from "../config/prisma";
import { decryptText } from "../util/crypto-helper";
import { AppError } from "../util/app-error";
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
        next(error);
    }
}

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
        throw new Error("Data akun tidak ditemukan");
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

export async function getAdminAccountController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const userId = req.user?.userId;

        if (!userId) {
            return res.status(401).json({
                errors: "Sesi telah berakhir. Silahkan login kembali",
            });
        }

        const account = await getAdminAccount(userId);

        return res.status(200).json({
            message: "Pengaturan akun berhasil dimuat",
            data: account,
        });
    } catch (error) {
        next(error);
    }
}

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
                "Nomor telepon wajib diisi"
            ];
        } else {
            const phoneRegex = /^\+?[0-9][0-9\s-]{7,18}$/;

            if (!phoneRegex.test(phoneNumber)) {
                errors.phone_number = [
                    "Format nomor telepon tidak valid"
                ];
            }
        }

        // Semua validasi dikembalikan sekaligus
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