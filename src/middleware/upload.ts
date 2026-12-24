import fs from "fs";
import path from "path";
import multer from "multer";
import { Request } from "express";
import { AppError } from "../util/app-error";

// Direktori upload dokumen
const documentUploadDir = path.resolve(
    process.cwd(),
    "uploads"
);

// Direktori upload foto/avatar
const photoUploadDir = path.resolve(
    process.cwd(),
    "uploads",
    "avatars"
);

// Pastikan direktori tersedia
[documentUploadDir, photoUploadDir].forEach((dir) => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
});

// Storage dokumen
const documentStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, documentUploadDir);
    },

    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;

        cb(null, `${unique}${ext}`);
    },
});

// Storage foto/avatar
const photoStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, photoUploadDir);
    },

    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;

        cb(null, `${unique}${ext}`);
    },
});

// Validasi ekstensi file
function createFileFilter(allowedExts: string[]) {
    return (
        _req: Request,
        file: Express.Multer.File,
        cb: multer.FileFilterCallback
    ) => {
        const ext = path.extname(file.originalname)
            .replace(".", "")
            .toLowerCase();

        if (!allowedExts.includes(ext)) {
            cb(
                new AppError(
                    `Format file harus ${allowedExts.join(", ").toUpperCase()}`,
                    400
                )
            );
            return;
        }

        cb(null, true);
    };
}

// Upload dokumen
export const uploadDocumentMiddleware = multer({
    storage: documentStorage,
    limits: {
        fileSize: 2 * 1024 * 1024,
    },
    fileFilter: createFileFilter([
        "pdf",
        "jpg",
        "jpeg",
        "png",
    ]),
});

// Upload foto/avatar
export const uploadPhotoMiddleware = multer({
    storage: photoStorage,
    limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1,
    },
    fileFilter: createFileFilter([
        "jpg",
        "jpeg",
        "png",
    ]),
});
