import {Request, Response, NextFunction} from "express";
import {AppError} from "../util/app-error";

export const authorizeRole = (allowedRoles: string[], forbiddenMessage = "Akses ditolak") => {
    const normalizedAllowed = new Set(allowedRoles.map((role) => role.replace(/\s+/g, "_").toUpperCase()));

    return (req: Request, _res: Response, next: NextFunction): void => {
        if(!req.user) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

        const currentRole = String(req.user.role).replace(/\s+/g, "_").toUpperCase();

        if(!normalizedAllowed.has(currentRole)) return next(new AppError(forbiddenMessage, 403));

        next();
    };
};