
import * as fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import { decryptText, hashNik } from "../util/crypto-helper";


const TIME_ZONE = "Asia/Makassar";

const MONTHS_ID = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
];

const MONTHS_SHORT = [
    "Jan", "Feb", "Mar", "Apr",
    "Mei", "Jun", "Jul", "Agu",
    "Sep", "Okt", "Nov", "Des",
];

function getDashboardPeriod() {
    const now = new Date();

    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: TIME_ZONE,
        year: "numeric",
        month: "numeric",
    }).formatToParts(now);

    const year = Number(
        parts.find((part) => part.type === "year")?.value
    );

    const month = Number(
        parts.find((part) => part.type === "month")?.value
    );

    // Awal bulan berjalan dalam WITA.
    const startDate = new Date(
        Date.UTC(year, month - 1, 1) - 8 * 60 * 60 * 1000
    );

    // Awal bulan berikutnya dalam WITA.
    const endDate = new Date(
        Date.UTC(year, month, 1) - 8 * 60 * 60 * 1000
    );

    return {
        year,
        month,
        startDate,
        endDate,
    };
}

export async function getAdminDashboard() {
    const {
        year,
        month,
        startDate,
        endDate,
    } = getDashboardPeriod();

    const [
        totalUsers,
        activeOpdesCount,
        activeOpdukCount,
        newCitizenUsers,
        monthlyActivities,
        villageDistribution,
        recentActivities,
    ] = await Promise.all([

        // 1. Total seluruh pengguna
        prisma.user.count(),

        // 2. Operator Desa aktif
        prisma.user.count({
            where: {
                role: "OPERATOR_DESA",
                isActive: true,
            },
        }),

        // 3. Operator Dukcapil aktif
        prisma.user.count({
            where: {
                role: "OPERATOR_DUKCAPIL",
                isActive: true,
            },
        }),

        // 4. Registrasi masyarakat per bulan
        prisma.$queryRaw<
            Array<{ month: number; total: bigint }>
        >`
            SELECT
                EXTRACT(
                    MONTH FROM created_at AT TIME ZONE 'Asia/Makassar'
                )::INTEGER AS month,
                COUNT(*)::BIGINT AS total
            FROM users
            WHERE role = 'MASYARAKAT'
              AND created_at >= ${startDate}
              AND created_at < ${endDate}
            GROUP BY month
            ORDER BY month
        `,

        // 5. Aktivitas pengguna per bulan
        prisma.$queryRaw<
            Array<{ month: number; total: bigint }>
        >`
            SELECT
                EXTRACT(
                    MONTH FROM created_at AT TIME ZONE 'Asia/Makassar'
                )::INTEGER AS month,
                COUNT(*)::BIGINT AS total
            FROM audit_logs
            WHERE created_at >= ${startDate}
              AND created_at < ${endDate}
            GROUP BY month
            ORDER BY month
        `,

        // 6. Distribusi permohonan berdasarkan desa
        prisma.$queryRaw<
            Array<{
                village_id: string;
                village_name: string;
                total: bigint;
            }>
        >`
            SELECT
                v.id AS village_id,
                v.name AS village_name,
                COUNT(a.id)::BIGINT AS total
            FROM applications a
            INNER JOIN villages v
                ON v.id = a.village_id
            WHERE a.created_at >= ${startDate}
              AND a.created_at < ${endDate}
            GROUP BY v.id, v.name
            ORDER BY total DESC, v.name ASC
        `,

        // 7. Aktivitas terbaru
        prisma.$queryRaw<
            Array<{
                id: string;
                time: string;
                role: string | null;
                activity: string;
                status: string;
            }>
        >`
            SELECT
                al.id,
                TO_CHAR(
                    al.created_at AT TIME ZONE 'Asia/Makassar',
                    'HH24:MI'
                ) AS time,
                u.role::TEXT AS role,
                al.description AS activity,
                CASE
                    WHEN al.is_success = TRUE THEN 'SUKSES'
                    ELSE 'GAGAL'
                END AS status
            FROM audit_logs al
            LEFT JOIN users u
                ON u.id = al.user_id
            ORDER BY al.created_at DESC
            LIMIT 10
        `,
    ]);

    // Membuat data 12 bulan dengan nilai 0
    // jika belum terdapat aktivitas atau registrasi.
    const citizenMonthlyMap = new Map(
        newCitizenUsers.map((item) => [
            Number(item.month),
            Number(item.total),
        ])
    );

    const activityMonthlyMap = new Map(
        monthlyActivities.map((item) => [
            Number(item.month),
            Number(item.total),
        ])
    );

    const newCitizenUsersMonthly = Array.from(
        { length: month },
        (_, index) => {
            const monthNumber = index + 1;

            return {
                month: MONTHS_ID[index],
                total: citizenMonthlyMap.get(monthNumber) ?? 0,
            };
        }
    );

    const monthlyUserActivity = Array.from(
        { length: month },
        (_, index) => {
            const monthNumber = index + 1;

            return {
                month: MONTHS_SHORT[index],
                total: activityMonthlyMap.get(monthNumber) ?? 0,
            };
        }
    );

    const villageItems = villageDistribution.map((item) => ({
        village_id: item.village_id,
        village_name: item.village_name,
        total: Number(item.total),
    }));

    const totalApplications = villageItems.reduce(
        (sum, item) => sum + item.total,
        0
    );

    return {
        period: {
            year,
            up_to_month: month,
        },

        summary: {
            total_users: totalUsers,
            active_opdes_count: activeOpdesCount,
            active_opduk_count: activeOpdukCount,
        },

        village_application_distribution: {
            total_applications: totalApplications,
            items: villageItems,
        },

        new_citizen_users_monthly: newCitizenUsersMonthly,

        monthly_user_activity: monthlyUserActivity,

        recent_activities: recentActivities,
    };
}

interface UpdateAdminAccountParams {
    userId: string;
    email: string;
    phoneNumber: string;
    avatar?: Express.Multer.File | undefined;
}

export async function updateAdminAccount(
    params: UpdateAdminAccountParams
) {
    const {
        userId,
        email,
        phoneNumber,
        avatar,
    } = params;

    const user = await prisma.user.findUnique({
        where: { id: userId },
    });

    if (!user) {
        throw new AppError("Data akun tidak ditemukan", 404);
    }

    const baseUrl = process.env.PUBLIC_API_URL?.replace(/\/$/, "");

    if (avatar && !baseUrl) {
        throw new AppError(
            "PUBLIC_API_URL belum dikonfigurasi",
            500
        );
    }

    const avatarUrl = avatar
        ? `${baseUrl}/uploads/avatars/${avatar.filename}`
        : user.avatarUrl;

    try {
        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: {
                email,
                phoneNumber,
                ...(avatar ? { avatarUrl } : {}),
            },
        });

        // Hapus avatar lama setelah database berhasil diperbarui
        if (avatar && user.avatarUrl) {
            const oldAvatarPath = getLocalAvatarPath(user.avatarUrl);

            if (oldAvatarPath) {
                try {
                    await fs.unlink(oldAvatarPath);
                } catch (error: any) {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Gagal menghapus avatar lama:",
                            error
                        );
                    }
                }
            }
        }

        return {
            id: updatedUser.id,
            full_name: updatedUser.fullName,
            role: updatedUser.role === "ADMIN_SISTEM"
                ? "Admin"
                : updatedUser.role,
            nik: decryptText(updatedUser.nikEncrypted),
            email: updatedUser.email,
            phone_number: updatedUser.phoneNumber,
            avatar_url: updatedUser.avatarUrl,
        };

    } catch (error: any) {
        if (error.code === "P2002") {
            throw new AppError(
                "Email atau nomor telepon sudah digunakan",
                409
            );
        }

        throw error;
    }

    function getLocalAvatarPath(avatarUrl: string): string | null {
        try {
            const pathname = new URL(avatarUrl).pathname;

            const prefix = "/uploads/avatars/";

            if (!pathname.startsWith(prefix)) {
                return null;
            }

            const filename = path.basename(pathname);

            // Pastikan hanya menghapus file di folder avatar
            if (!filename || filename !== path.basename(pathname)) {
                return null;
            }

            return path.resolve(
                process.cwd(),
                "uploads",
                "avatars",
                filename
            );
        } catch {
            return null;
        }
    }
}

interface UpdateNotificationPreferenceParams {
    userId: string;
    preferenceId: string;
    isEnabled: boolean;
}

export async function updateNotificationPreference(
    params: UpdateNotificationPreferenceParams
) {
    const {
        userId,
        preferenceId,
        isEnabled,
    } = params;

    // Cari master notification preference
    const preference = await prisma.notificationPreference.findFirst({
        where: {
            id: preferenceId,
            isActive: true,
        },
        select: {
            id: true,
            code: true,
            title: true,
        },
    });

    if (!preference) {
        throw new AppError(
            "Preferensi notifikasi tidak ditemukan",
            404
        );
    }

    // Insert atau update konfigurasi pengguna
    await prisma.userNotificationPreference.upsert({
        where: {
            userId_preferenceId: {
                userId,
                preferenceId,
            },
        },
        update: {
            isEnabled,
            updatedAt: new Date(),
        },
        create: {
            userId,
            preferenceId,
            isEnabled,
            updatedAt: new Date(),
        },
    });

    return {
        preference_id: preference.id,
        code: preference.code,
        title: preference.title,
        is_enabled: isEnabled,
    };
}

interface GetAdminUsersParams {
    search?: string;
    villageId?: string;
    status?: "Aktif" | "Nonaktif";
    page: number;
    size: number;
}

interface AdminUserRow {
    id: string;
    full_name: string;
    username: string | null;
    nik_encrypted: string;
    phone_number: string;
    district_name: string | null;
    village_name: string | null;
    registered_at: Date;
    status: string;
}

export async function getAdminUsers(
    params: GetAdminUsersParams
) {
    const {
        search,
        villageId,
        status,
        page,
        size,
    } = params;

    const offset = (page - 1) * size;

    // ==========================================
    // BUILD FILTER
    // ==========================================

    const conditions: Prisma.Sql[] = [
        Prisma.sql`u.role::text = 'MASYARAKAT'`,
    ];

    // Search nama, username, desa, kecamatan, dan NIK
    if (search) {
        const keyword = `%${search}%`;

        const searchConditions: Prisma.Sql[] = [
            Prisma.sql`u.full_name ILIKE ${keyword}`,
            Prisma.sql`COALESCE(u.username, '') ILIKE ${keyword}`,
            Prisma.sql`COALESCE(v.name, '') ILIKE ${keyword}`,
            Prisma.sql`COALESCE(d.name, '') ILIKE ${keyword}`,
        ];

        // NIK disimpan dalam bentuk hash.
        // Pencarian NIK menggunakan exact match.
        if (/^\d{16}$/.test(search)) {
            const nikHash = hashNik(search);

            searchConditions.push(
                Prisma.sql`u.nik_hash = ${nikHash}`
            );
        }

        conditions.push(
            Prisma.sql`(${Prisma.join(searchConditions, " OR ")})`
        );
    }

    // Filter desa
    if (villageId) {
        conditions.push(
            Prisma.sql`u.village_id = ${villageId}::uuid`
        );
    }

    // Filter status
    if (status === "Aktif") {
        conditions.push(
            Prisma.sql`u.is_active = TRUE`
        );
    } else if (status === "Nonaktif") {
        conditions.push(
            Prisma.sql`u.is_active = FALSE`
        );
    }

    const whereClause = Prisma.sql`
        WHERE ${Prisma.join(conditions, " AND ")}
    `;

    // ==========================================
    // GET TOTAL DATA
    // ==========================================

    const countResult = await prisma.$queryRaw<
        Array<{ total_data: number }>
    >`
        SELECT COUNT(*)::int AS total_data
        FROM users u
        LEFT JOIN villages v
            ON v.id = u.village_id
        LEFT JOIN districts d
            ON d.id = v.district_id
        ${whereClause}
    `;

    const totalData = countResult[0]?.total_data ?? 0;

    // ==========================================
    // GET USERS
    // ==========================================

    const users = await prisma.$queryRaw<AdminUserRow[]>`
        SELECT
            u.id::text AS id,
            u.full_name,
            u.username,
            u.nik_encrypted,
            u.phone_number,
            d.name AS district_name,
            v.name AS village_name,
            u.created_at AS registered_at,
            CASE
                WHEN u.is_active = TRUE THEN 'AKTIF'
                ELSE 'NONAKTIF'
            END AS status
        FROM users u
        LEFT JOIN villages v
            ON v.id = u.village_id
        LEFT JOIN districts d
            ON d.id = v.district_id
        ${whereClause}
        ORDER BY u.created_at DESC
        LIMIT ${size}
        OFFSET ${offset}
    `;

    // ==========================================
    // FORMAT RESPONSE
    // ==========================================

    const data = users.map((user) => ({
        id: user.id,
        full_name: user.full_name,
        username: user.username,
        nik: decryptText(user.nik_encrypted),
        phone_number: user.phone_number,
        district_name: user.district_name,
        village_name: user.village_name,
        registered_at: user.registered_at.toISOString(),
        status: user.status,
    }));

    return {
        data,
        paging: {
            current_page: page,
            total_page: Math.ceil(totalData / size),
            size,
            total_data: totalData,
        },
    };
}


interface GetAdminOperatorsParams {
    search?: string;
    role?: "Operator Desa" | "Operator Dukcapil";
    villageId?: string;
    page: number;
    size: number;
}

interface AdminOperatorRow {
    id: string;
    full_name: string;
    email: string;
    role: string;
    village_name: string | null;
    registered_at: Date;
    status: string;
}

export async function getAdminOperators(
    params: GetAdminOperatorsParams
) {
    const {
        search,
        role,
        villageId,
        page,
        size,
    } = params;

    const offset = (page - 1) * size;

    const conditions: Prisma.Sql[] = [
        Prisma.sql`
            u.role::text IN (
                'OPERATOR DESA',
                'OPERATOR DUKCAPIL'
            )
        `,
    ];

    if (role === "Operator Desa") {
        conditions.push(
            Prisma.sql`u.role::text = 'OPERATOR DESA'`
        );
    }

    if (role === "Operator Dukcapil") {
        conditions.push(
            Prisma.sql`u.role::text = 'OPERATOR DUKCAPIL'`
        );
    }

    if (search?.trim()) {
        const keyword = `%${search.trim()}%`;

        conditions.push(
            Prisma.sql`
                (
                    u.full_name ILIKE ${keyword}
                    OR u.email ILIKE ${keyword}
                    OR COALESCE(village_data.village_names, '')
                        ILIKE ${keyword}
                    OR COALESCE(village_data.district_names, '')
                        ILIKE ${keyword}
                )
            `
        );
    }

    if (villageId) {
        conditions.push(
            Prisma.sql`
                (
                    u.village_id = ${villageId}::uuid
                    OR EXISTS (
                        SELECT 1
                        FROM operator_villages ov_filter
                        WHERE ov_filter.user_id = u.id
                          AND ov_filter.village_id = ${villageId}::uuid
                    )
                )
            `
        );
    }

    const whereClause = Prisma.sql`
        WHERE ${Prisma.join(conditions, " AND ")}
    `;

    const villageJoin = Prisma.sql`
        LEFT JOIN LATERAL (
            SELECT
                STRING_AGG(
                    DISTINCT village_items.village_name,
                    ', ' ORDER BY village_items.village_name
                ) AS village_names,

                STRING_AGG(
                    DISTINCT village_items.district_name,
                    ', ' ORDER BY village_items.district_name
                ) AS district_names

            FROM (
                SELECT
                    v.name AS village_name,
                    d.name AS district_name
                FROM villages v
                LEFT JOIN districts d
                    ON d.id = v.district_id
                WHERE v.id = u.village_id

                UNION

                SELECT
                    v.name AS village_name,
                    d.name AS district_name
                FROM operator_villages ov
                INNER JOIN villages v
                    ON v.id = ov.village_id
                LEFT JOIN districts d
                    ON d.id = v.district_id
                WHERE ov.user_id = u.id
            ) AS village_items

        ) AS village_data ON TRUE
    `;

    const countResult = await prisma.$queryRaw<
        Array<{ total_data: number }>
    >`
        SELECT COUNT(*)::int AS total_data
        FROM users u
        ${villageJoin}
        ${whereClause}
    `;

    const totalData = countResult[0]?.total_data ?? 0;

    const operators = await prisma.$queryRaw<
        AdminOperatorRow[]
    >`
        SELECT
            u.id::text AS id,
            u.full_name,
            u.email,
            u.role::text AS role,
            village_data.village_names AS village_name,
            u.created_at AS registered_at,

            CASE
                WHEN u.is_active THEN 'Aktif'
                ELSE 'Nonaktif'
            END AS status

        FROM users u
        ${villageJoin}
        ${whereClause}

        ORDER BY
            u.created_at DESC,
            u.id ASC

        LIMIT ${size}
        OFFSET ${offset}
    `;

    return {
        data: operators.map((operator) => ({
            id: operator.id,
            full_name: operator.full_name,
            email: operator.email,
            role:
                operator.role === "OPERATOR DESA"
                    ? "Operator Desa"
                    : "Operator Dukcapil",
            village_name: operator.village_name,
            registered_at:
                operator.registered_at.toISOString(),
            status: operator.status,
        })),

        paging: {
            current_page: page,
            total_page:
                totalData === 0
                    ? 0
                    : Math.ceil(totalData / size),
            size,
            total_data: totalData,
        },
    };
}