import { Request, Response, NextFunction } from "express";
import { AppError } from "../util/app-error";

function normalizeRole(role: string): string {
    return role.trim().toUpperCase().replace(/\s+/g, "_");
}

function getForbiddenMessage(allowedRoles: string[]): string {
    const normalized = allowedRoles.map(normalizeRole);
    if (normalized.length === 1 && normalized[0] === "MASYARAKAT") {
        return "Akses ditolak. Halaman ini khusus untuk Masyarakat";
    }
    if (normalized.length === 1 && normalized[0] === "OPERATOR_DUKCAPIL") {
        return "Akses ditolak. Halaman ini khusus untuk Operator Dukcapil";
    }
    return "Akses ditolak. Anda tidak memiliki hak akses untuk fitur ini";
}

export const authorize = (...allowedRoles: string[]) => {
    const allowedSet = new Set(allowedRoles.map(normalizeRole));

    return (req: Request, _res: Response, next: NextFunction): void => {
        if (!req.user) {
            return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));
        }

        const userRole = normalizeRole(req.user.role);
        if (!allowedSet.has(userRole)) {
            return next(new AppError(getForbiddenMessage(allowedRoles), 403));
        }

        next();
    };
};