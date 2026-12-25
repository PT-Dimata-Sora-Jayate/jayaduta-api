
import { Request, Response, NextFunction } from "express";
import fs from "fs/promises";
import path from "path";

import {
    getAdminDashboard,
    updateAdminAccount,
    updateNotificationPreference as updateNotificationPreferenceService,
    getAdminUsers,
    getAdminOperators,
    createAdminOperator,
    getAdminOperatorDetail,
    updateAdminOperator as updateAdminOperatorService
} from "../service/admin-dashboard-service";

import { prisma } from "../config/prisma";
import { decryptText } from "../util/crypto-helper";
import { AppError } from "../util/app-error";
import { UserRole } from "@prisma/client";

// ==========================================
// GET ADMIN DASHBOARD
// ==========================================

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

export async function createAdminOperatorController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const body = req.body ?? {};

        const errors: Record<string, string> = {};

        const fullName =
            typeof body.full_name === "string"
                ? body.full_name.trim()
                : "";

        const nik =
            typeof body.nik === "string"
                ? body.nik.trim()
                : "";

        const username =
            typeof body.username === "string"
                ? body.username.trim()
                : "";

        const email =
            typeof body.email === "string"
                ? body.email.trim().toLowerCase()
                : "";

        const phoneNumber =
            typeof body.phone_number === "string"
                ? body.phone_number.trim()
                : "";

        const password =
            typeof body.password === "string"
                ? body.password
                : "";

        // Validasi nama
        if (!fullName) {
            errors.full_name = "Nama lengkap wajib diisi";
        } else if (fullName.length > 150) {
            errors.full_name =
                "Nama lengkap maksimal 150 karakter";
        }

        // Validasi NIK
        if (!/^\d{16}$/.test(nik)) {
            errors.nik = "NIK harus terdiri dari 16 digit";
        }

        // Validasi username
        if (!username) {
            errors.username = "Username wajib diisi";
        } else if (
            username.length < 3 ||
            username.length > 50 ||
            !/^[a-zA-Z0-9._-]+$/.test(username)
        ) {
            errors.username =
                "Username harus 3-50 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung";
        }

        // Validasi email
        if (
            !email ||
            email.length > 150 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            errors.email = "Format email tidak valid";
        }

        // Validasi nomor telepon
        if (!/^\+?\d{8,20}$/.test(phoneNumber)) {
            errors.phone_number =
                "Nomor telepon harus terdiri dari 8-20 digit";
        }

        // Validasi password
        if (
            password.length < 8 ||
            !/[A-Za-z]/.test(password) ||
            !/\d/.test(password)
        ) {
            errors.password =
                "Password minimal 8 karakter dan harus mengandung huruf serta angka";
        }

        // Normalisasi role
        let role: UserRole | null = null;

        if (
            body.role === "Operator Desa" ||
            body.role === "OPERATOR_DESA"
        ) {
            role = UserRole.OPERATOR_DESA;
        } else if (
            body.role === "Operator Dukcapil" ||
            body.role === "OPERATOR_DUKCAPIL"
        ) {
            role = UserRole.OPERATOR_DUKCAPIL;
        } else {
            errors.role =
                "Role harus Operator Desa atau Operator Dukcapil";
        }

        // Validasi assigned_village_ids
        const rawVillageIds = body.assigned_village_ids;

        let assignedVillageIds: string[] = [];

        if (rawVillageIds !== undefined) {
            if (
                !Array.isArray(rawVillageIds) ||
                !rawVillageIds.every(
                    (id: unknown) => typeof id === "string"
                )
            ) {
                errors.assigned_village_ids =
                    "Penugasan desa harus berupa array ID desa";
            } else {
                assignedVillageIds = rawVillageIds.map(
                    (id: string) => id.trim()
                );

                if (
                    assignedVillageIds.some(
                        (id) => !UUID_REGEX.test(id)
                    )
                ) {
                    errors.assigned_village_ids =
                        "Terdapat format UUID desa yang tidak valid";
                } else if (
                    new Set(assignedVillageIds).size !==
                    assignedVillageIds.length
                ) {
                    errors.assigned_village_ids =
                        "Terdapat ID desa yang duplikat";
                }
            }
        }

        if (role === UserRole.OPERATOR_DESA) {
            if (assignedVillageIds.length === 0) {
                errors.assigned_village_ids =
                    "Operator Desa wajib memiliki minimal satu desa";
            }
        }

        if (
            role === UserRole.OPERATOR_DUKCAPIL &&
            assignedVillageIds.length > 0
        ) {
            errors.assigned_village_ids =
                "Operator Dukcapil tidak boleh ditugaskan ke desa";
        }

        if (Object.keys(errors).length > 0) {
            throw new AppError(
                "Validasi gagal",
                400,
                errors
            );
        }

        const adminUserId = req.user?.userId;

        if (!adminUserId) {
            throw new AppError(
                "Sesi telah berakhir. Silahkan login kembali",
                401
            );
        }

        const data = await createAdminOperator({
            fullName,
            nik,
            username,
            email,
            phoneNumber,
            password,
            role: role!,
            assignedVillageIds,
            adminUserId,
        });

        return res.status(201).json({
            message: "Akun operator berhasil ditambahkan",
            data,
        });
    } catch (error) {
        next(error);
    }
}

export async function getAdminOperatorDetailController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const id = String(req.params.id ?? "").trim();

        // Validasi UUID
        if (!UUID_REGEX.test(id)) {
            return res.status(400).json({
                errors: {
                    id: [
                        "ID operator tidak valid",
                    ],
                },
            });
        }

        // Validasi sesi
        const userId = req.user?.userId;

        if (!userId) {
            return res.status(401).json({
                errors:
                    "Sesi telah berakhir. Silahkan login kembali",
            });
        }

        const operator = await getAdminOperatorDetail(id);

        // Data tidak ditemukan atau bukan akun operator
        if (!operator) {
            return res.status(404).json({
                errors: "Data operator tidak ditemukan",
            });
        }

        return res.status(200).json({
            message: "Detail operator berhasil dimuat",
            data: operator,
        });

    } catch (error) {
        return next(error);
    }
}

// ==========================================
// UPDATE ADMIN OPERATOR
// ==========================================

export async function updateAdminOperatorController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        // ==========================================
        // GET PARAMS
        // ==========================================

        const userId = String(
            req.params.userId ?? ""
        ).trim();

        const adminUserId = req.user?.userId;

        // ==========================================
        // GET REQUEST BODY
        // ==========================================

        const {
            full_name,
            username,
            email,
            phone_number,
            password,
            role,
            assignment,
        } = req.body ?? {};

        const errors: Record<string, string[]> = {};

        // ==========================================
        // VALIDATE SESSION
        // ==========================================

        if (!adminUserId) {
            throw new AppError(
                "Sesi telah berakhir. Silahkan login kembali",
                401
            );
        }

        // ==========================================
        // VALIDATE USER ID
        // ==========================================

        if (!UUID_REGEX.test(userId)) {
            errors.userId = [
                "ID operator tidak valid",
            ];
        }

        // ==========================================
        // VALIDATE FULL NAME
        // ==========================================

        if (
            typeof full_name !== "string" ||
            !full_name.trim()
        ) {
            errors.full_name = [
                "Nama lengkap wajib diisi",
            ];
        } else if (full_name.trim().length > 150) {
            errors.full_name = [
                "Nama lengkap maksimal 150 karakter",
            ];
        }

        // ==========================================
        // VALIDATE USERNAME
        // ==========================================

        if (
            typeof username !== "string" ||
            !username.trim()
        ) {
            errors.username = [
                "Username wajib diisi",
            ];
        } else if (
            !/^[a-zA-Z0-9._-]{3,50}$/.test(
                username.trim()
            )
        ) {
            errors.username = [
                "Username harus 3-50 karakter dan hanya boleh menggunakan huruf, angka, titik, underscore, atau strip",
            ];
        }

        // ==========================================
        // VALIDATE EMAIL
        // ==========================================

        if (
            typeof email !== "string" ||
            !email.trim()
        ) {
            errors.email = [
                "Email wajib diisi",
            ];
        } else if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
                email.trim()
            )
        ) {
            errors.email = [
                "Format email tidak valid",
            ];
        }

        // ==========================================
        // VALIDATE PHONE NUMBER
        // ==========================================

        if (
            typeof phone_number !== "string" ||
            !phone_number.trim()
        ) {
            errors.phone_number = [
                "Nomor telepon wajib diisi",
            ];
        } else if (
            !/^\+?[0-9][0-9\s-]{7,18}$/.test(
                phone_number.trim()
            )
        ) {
            errors.phone_number = [
                "Format nomor telepon tidak valid",
            ];
        }

        // ==========================================
        // VALIDATE PASSWORD
        // ==========================================

        let normalizedPassword: string | undefined;

        if (password !== undefined && password !== null) {
            if (typeof password !== "string") {
                errors.password = [
                    "Password harus berupa string",
                ];
            } else if (password.trim() !== "") {
                if (
                    password.length < 8 ||
                    !/[A-Za-z]/.test(password) ||
                    !/\d/.test(password)
                ) {
                    errors.password = [
                        "Password minimal 8 karakter dan harus mengandung huruf serta angka",
                    ];
                } else {
                    normalizedPassword = password;
                }
            }
        }

        // ==========================================
        // VALIDATE ROLE
        // ==========================================

        const allowedRoles = [
            "Operator Desa",
            "Operator Dukcapil",
        ];

        if (
            typeof role !== "string" ||
            !allowedRoles.includes(role)
        ) {
            errors.role = [
                "Role harus Operator Desa atau Operator Dukcapil",
            ];
        }

        // ==========================================
        // VALIDATE ASSIGNMENT OBJECT
        // ==========================================

        if (
            !assignment ||
            typeof assignment !== "object" ||
            Array.isArray(assignment)
        ) {
            errors.assignment = [
                "Assignment wajib berupa object",
            ];
        }

        // ==========================================
        // NORMALIZE WORK UNIT
        // ==========================================

        const rawWorkUnit = assignment?.work_unit;

        let workUnit = "";

        if (typeof rawWorkUnit === "string") {
            workUnit = rawWorkUnit.trim();
        } else if (
            Array.isArray(rawWorkUnit) &&
            rawWorkUnit.length === 1 &&
            typeof rawWorkUnit[0] === "string"
        ) {
            workUnit = rawWorkUnit[0].trim();
        }

        if (!workUnit) {
            errors.work_unit = [
                "Unit kerja wajib diisi",
            ];
        } else if (workUnit.length > 150) {
            errors.work_unit = [
                "Unit kerja maksimal 150 karakter",
            ];
        }

        // ==========================================
        // NORMALIZE VILLAGE IDS
        // Accept UUID or UUID[]
        // ==========================================

        const rawVillageIds = assignment?.village_id;

        let assignedVillageIds: string[] = [];

        if (rawVillageIds === undefined || rawVillageIds === null || rawVillageIds === "") {
            assignedVillageIds = [];
        } else if (typeof rawVillageIds === "string") {
            assignedVillageIds = [
                rawVillageIds.trim(),
            ];
        } else if (Array.isArray(rawVillageIds)) {
            if (
                !rawVillageIds.every(
                    (id: unknown) =>
                        typeof id === "string"
                )
            ) {
                errors.village_id = [
                    "ID desa harus berupa string UUID",
                ];
            } else {
                assignedVillageIds = rawVillageIds.map(
                    (id: string) => id.trim()
                );
            }
        } else {
            errors.village_id = [
                "ID desa harus berupa UUID atau array UUID",
            ];
        }

        // ==========================================
        // VALIDATE VILLAGE UUID
        // ==========================================

        if (
            assignedVillageIds.some(
                (id) => !UUID_REGEX.test(id)
            )
        ) {
            errors.village_id = [
                "Terdapat ID desa yang tidak valid",
            ];
        }

        if (
            new Set(assignedVillageIds).size !==
            assignedVillageIds.length
        ) {
            errors.village_id = [
                "Terdapat ID desa yang duplikat",
            ];
        }

        // ==========================================
        // NORMALIZE DISTRICT IDS
        // Accept UUID or UUID[]
        // ==========================================

        const rawDistrictIds = assignment?.district_id;

        let assignedDistrictIds: string[] = [];

        if (rawDistrictIds === undefined || rawDistrictIds === null || rawDistrictIds === "") {
            assignedDistrictIds = [];
        } else if (typeof rawDistrictIds === "string") {
            assignedDistrictIds = [
                rawDistrictIds.trim(),
            ];
        } else if (Array.isArray(rawDistrictIds)) {
            if (
                !rawDistrictIds.every(
                    (id: unknown) =>
                        typeof id === "string"
                )
            ) {
                errors.district_id = [
                    "ID kecamatan harus berupa string UUID",
                ];
            } else {
                assignedDistrictIds = rawDistrictIds.map(
                    (id: string) => id.trim()
                );
            }
        } else {
            errors.district_id = [
                "ID kecamatan harus berupa UUID atau array UUID",
            ];
        }

        // ==========================================
        // VALIDATE DISTRICT UUID
        // ==========================================

        if (
            assignedDistrictIds.some(
                (id) => !UUID_REGEX.test(id)
            )
        ) {
            errors.district_id = [
                "Terdapat ID kecamatan yang tidak valid",
            ];
        }

        if (
            new Set(assignedDistrictIds).size !==
            assignedDistrictIds.length
        ) {
            errors.district_id = [
                "Terdapat ID kecamatan yang duplikat",
            ];
        }

        // ==========================================
        // VALIDATE ROLE ASSIGNMENT
        // ==========================================

        if (role === "Operator Desa") {
            if (assignedVillageIds.length === 0) {
                errors.village_id = [
                    "Operator Desa wajib memiliki minimal satu desa",
                ];
            }

            if (assignedDistrictIds.length === 0) {
                errors.district_id = [
                    "Operator Desa wajib memiliki minimal satu kecamatan",
                ];
            }
        }

        if (role === "Operator Dukcapil") {
            if (
                assignedVillageIds.length > 0 ||
                assignedDistrictIds.length > 0
            ) {
                errors.assignment = [
                    "Operator Dukcapil tidak boleh memiliki assignment desa atau kecamatan",
                ];
            }
        }

        // ==========================================
        // RETURN VALIDATION ERRORS
        // ==========================================

        if (Object.keys(errors).length > 0) {
            throw new AppError(
                "Validasi gagal",
                400,
                errors
            );
        }

        // ==========================================
        // CALL SERVICE
        // ==========================================

        const result = await updateAdminOperatorService({
            userId,
            adminUserId,

            fullName: full_name.trim(),

            username: username.trim(),

            email: email.trim().toLowerCase(),

            phoneNumber: phone_number.trim(),

            ...(normalizedPassword !== undefined
                ? { password: normalizedPassword }
                : {}),

            role: role as
                | "Operator Desa"
                | "Operator Dukcapil",

            workUnit,

            assignedVillageIds,

            assignedDistrictIds,
        });

        // ==========================================
        // RESPONSE
        // ==========================================

        return res.status(200).json({
            message: "Data operator berhasil diperbarui",
            data: result,
        });

    } catch (error) {
        return next(error);
    }
}