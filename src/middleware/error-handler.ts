import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { AppError } from "../util/app-error";
import { logger } from "../util/logger";

function formatFieldKey(path: PropertyKey[]): string {
    const filtered = path.filter((part) => part !== "body" && part !== "query" && part !== "params");
    const target = filtered.length > 0 ? filtered : path;
    return target.map(String).join(".");
}

export const errorHandler = (err: Error, _req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof ZodError) {
        const fieldErrors: Record<string, string[]> = {};

        for (const issue of err.issues) {
            const key = formatFieldKey(issue.path);
            if (!fieldErrors[key]) fieldErrors[key] = [];
            fieldErrors[key].push(issue.message);
        }

        res.status(400).json({
            errors: fieldErrors
        });
        return;
    }

    if (err instanceof AppError) {
        res.status(err.statusCode).json({
            errors: err.errors ?? err.message
        });
        return;
    }

    if (err instanceof SyntaxError && "status" in err && err.status === 400 && "body" in err) {
        res.status(400).json({
            errors: {
                body: ["Format JSON tidak valid"]
            }
        });
        return;
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
            const target = (err.meta?.target as string[]) || [];
            const fieldErrors: Record<string, string[]> = {};

            for (const col of target) {
                fieldErrors[col] = [`${col} sudah terdaftar`];
            }

            res.status(409).json({
                errors: Object.keys(fieldErrors).length > 0
                    ? fieldErrors
                    : "Data sudah terdaftar"
            });
            return;
        }
    }

    logger.error("UNHANDLED ERROR : ", err);

    res.status(500).json({
        errors: process.env.NODE_ENV === "production"
            ? "Terjadi kesalahan pada server"
            : err.message || "Terjadi kesalahan pada server"
    });
};