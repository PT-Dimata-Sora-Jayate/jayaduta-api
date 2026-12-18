import fs from "fs";
import path from "path";
import multer from "multer";
import { Request } from "express";
import { AppError } from "../util/app-error";

const uploadDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, uploadDir);
    },
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
        cb(null, `${unique}${ext}`);
    },
});

function createFileFilter(allowedExts: string[]) {
    return (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
        const ext = path.extname(file.originalname).replace(".", "").toLowerCase();
        if (!allowedExts.includes(ext)) {
            cb(new AppError(`Format file harus ${allowedExts.join(", ").toUpperCase()}`, 400));
            return;
        }
        cb(null, true);
    };
}

export const uploadDocumentMiddleware = multer({
    storage,
    limits: { fileSize: 2 * 1024 * 1024 }, // Default 2 MB
    fileFilter: createFileFilter(["pdf", "jpg", "jpeg", "png"]),
});

export const uploadPhotoMiddleware = multer({
    storage,
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: createFileFilter(["jpg", "jpeg", "png"]),
});