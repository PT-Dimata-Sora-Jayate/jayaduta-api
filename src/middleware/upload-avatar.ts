import fs from "fs";
import path from "path";
import multer from "multer";
import {Request, Response, NextFunction} from "express";
import {AppError} from "../util/app-error";

const AVATAR_UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "avatars");
const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/jpg"]);
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png"]);

if(!fs.existsSync(AVATAR_UPLOAD_DIR)) fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, AVATAR_UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
        const uniqueName = "avatar-" + Date.now() + "-" + Math.round(Math.random() * 1e9) + ext;
        cb(null, uniqueName);
    }
});

const multerUpload = multer({
    storage,
    limits: {
        fileSize: MAX_AVATAR_SIZE_BYTES
    },
    fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const isMimeValid = ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase());
        const isExtValid = ALLOWED_EXTENSIONS.has(ext);

        if(!isMimeValid || !isExtValid) {
            cb(new AppError("Format foto profil harus berupa JPG, JPEG, atau PNG", 400));
            return;
        }

        cb(null, true);
    }
});

export const uploadAvatar = (req: Request, res: Response, next: NextFunction) => {
    multerUpload.single("avatar")(req, res, (err: unknown) => {
        if(!err){
            next();
            return;
        }

        if(err instanceof AppError){
            next(err);
            return;
        }

        if(err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"){
            next(new AppError("Ukuran foto profil maksimal 2MB", 400));
            return;
        }

        next(new AppError("Format foto profil harus berupa JPG, JPEG, atau PNG", 400));
    });
};