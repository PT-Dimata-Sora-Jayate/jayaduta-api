import { Request, Response, NextFunction } from "express";
import { PublicService } from "../service/public-service";

export class PublicController {
    // GET /api/v1/services
    public static async listServices(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const parentId = typeof req.query.parentId === "string" ? req.query.parentId : undefined;
            const active = typeof req.query.active === "string" ? req.query.active : undefined;
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const data = await PublicService.listServices({
                ...(parentId !== undefined ? { parentId } : {}),
                ...(active !== undefined ? { active } : {}),
                ...(search !== undefined ? { search } : {}),
            });

            res.status(200).json({
                message: "Daftar layanan berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/services/:id
    public static async getServiceDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await PublicService.getServiceDetail(String(req.params.id));

            res.status(200).json({
                message: "Detail layanan berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/announcements
    public static async listAnnouncements(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = req.query.page ? Number(req.query.page) : 1;
            const limit = req.query.limit ? Number(req.query.limit) : 10;
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const result = await PublicService.listAnnouncements({
                page,
                limit,
                ...(search !== undefined ? { search } : {}),
            });

            res.status(200).json({
                message: "Daftar info terbaru berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/announcements/:id
    public static async getAnnouncementDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await PublicService.getAnnouncementDetail(String(req.params.id));

            res.status(200).json({
                message: "Detail info berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/public/office-info
    public static async getOfficeInfo(_req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await PublicService.getOfficeInfo();

            res.status(200).json({
                message: "Informasi kantor berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }
}