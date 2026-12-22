
import { Request, Response, NextFunction } from "express";
import { AppError } from "../util/app-error";

/**
 * Normalisasi role agar konsisten.
 *
 * ADMIN SISTEM     -> ADMIN_SISTEM
 * admin sistem     -> ADMIN_SISTEM
 * OPERATOR DESA    -> OPERATOR_DESA
 */
function normalizeRole(role: string): string {
    return role.trim().toUpperCase().replace(/\s+/g, "_");
}

/**
 * Pesan error berdasarkan role yang diizinkan.
 */
function getForbiddenMessage(allowedRoles: string[]): string {
    const normalized = allowedRoles.map(normalizeRole);

    if (
        normalized.length === 1 &&
        normalized[0] === "MASYARAKAT"
    ) {
        return "Akses ditolak. Halaman ini khusus untuk Masyarakat";
    }

    if (
        normalized.length === 1 &&
        normalized[0] === "OPERATOR_DUKCAPIL"
    ) {
        return "Akses ditolak. Halaman ini khusus untuk Operator Dukcapil";
    }

    if (
        normalized.length === 1 &&
        normalized[0] === "ADMIN_SISTEM"
    ) {
        return "Akses ditolak. Halaman ini khusus untuk Admin Sistem";
    }

    if (
        normalized.length === 1 &&
        normalized[0] === "OPERATOR_DESA"
    ) {
        return "Akses ditolak. Halaman ini khusus untuk Operator Desa";
    }

    return "Akses ditolak. Anda tidak memiliki hak akses untuk fitur ini";
}

/**
 * Middleware authorize utama.
 *
 * Digunakan untuk memberikan akses kepada satu
 * atau beberapa role sekaligus.
 */
export const authorize = (...allowedRoles: string[]) => {
    const allowedSet = new Set(allowedRoles.map(normalizeRole));

    return (
        req: Request,
        _res: Response,
        next: NextFunction
    ): void => {

        if (!req.user) {
            return next(
                new AppError(
                    "Sesi telah berakhir. Silakan login kembali",
                    401
                )
            );
        }

        const userRole = normalizeRole(req.user.role);

        if (!allowedSet.has(userRole)) {
            return next(
                new AppError(
                    getForbiddenMessage(allowedRoles),
                    403
                )
            );
        }

        return next();
    };
};

/**
 * Middleware khusus berdasarkan role.
 *
 * Menggunakan authorize() agar tidak terjadi
 * duplikasi logika validasi role.
 */

// Admin Sistem
export const requireSystemAdmin = authorize(
    "ADMIN SISTEM"
);

// Operator Desa
export const requireOperatorDesa = authorize(
    "OPERATOR DESA"
);

// Operator Dukcapil
export const requireOperatorDukcapil = authorize(
    "OPERATOR DUKCAPIL"
);

// Masyarakat
export const requireMasyarakat = authorize(
    "MASYARAKAT"
);

// Admin Sistem dan Operator Desa
export const requireAdminOrOperatorDesa = authorize(
    "ADMIN SISTEM",
    "OPERATOR DESA"
);

// Admin Sistem dan Operator Dukcapil
export const requireAdminOrOperatorDukcapil = authorize(
    "ADMIN SISTEM",
    "OPERATOR DUKCAPIL"
);
