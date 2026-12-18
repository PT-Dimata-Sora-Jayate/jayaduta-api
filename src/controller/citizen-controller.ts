import { Request, Response, NextFunction } from "express";
import { CitizenService } from "../service/citizen-service";

export class CitizenController {
    // GET /api/v1/citizen/dashboard
    public static async getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await CitizenService.getDashboard(req.user!.userId);

            res.status(200).json({
                message: "Data dashboard berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/applications
    public static async listApplications(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const uiStatus = typeof req.query.uiStatus === "string" ? req.query.uiStatus.trim() : undefined;
            const page = req.query.page ? Number(req.query.page) : 1;
            const limit = req.query.limit ? Number(req.query.limit) : 10;

            const result = await CitizenService.listApplications(req.user!.userId, {
                ...(uiStatus ? { uiStatus } : {}),
                page,
                limit,
            });

            res.status(200).json({
                message: "Daftar permohonan berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/applications/:id
    public static async getApplicationDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userAgent = req.header("user-agent");
            const data = await CitizenService.getApplicationDetail(
                req.user!.userId,
                String(req.params.id),
                {
                    ...(req.ip ? { ipAddress: req.ip } : {}),
                    ...(userAgent ? { userAgent } : {}),
                }
            );

            res.status(200).json({
                message: "Detail permohonan berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/applications/:id/timeline
    public static async getApplicationTimeline(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await CitizenService.getApplicationTimeline(
                req.user!.userId,
                String(req.params.id)
            );

            res.status(200).json({
                message: "Riwayat progres berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/documents
    public static async listDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = req.query.page ? Number(req.query.page) : 1;
            const limit = req.query.limit ? Number(req.query.limit) : 10;

            const result = await CitizenService.listDocuments(req.user!.userId, { page, limit });

            res.status(200).json({
                message: "Daftar dokumen berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/documents/:docId/preview
    public static async previewDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await CitizenService.previewDocument(
                req.user!.userId,
                String(req.params.docId),
                { ...(req.ip ? { ipAddress: req.ip } : {}) }
            );

            res.status(200).json({
                message: "Pratinjau dokumen berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/documents/:docId/download
    public static async downloadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const file = await CitizenService.getDocumentForDownload(
                req.user!.userId,
                String(req.params.docId),
                { ...(req.ip ? { ipAddress: req.ip } : {}) }
            );

            res.download(file.filePath, file.fileName);
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/applications/:id/review-form
    public static async getReviewForm(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userAgent = req.header("user-agent");
            const data = await CitizenService.getReviewForm(
                req.user!.userId,
                String(req.params.id),
                {
                    ...(req.ip ? { ipAddress: req.ip } : {}),
                    ...(userAgent ? { userAgent } : {}),
                }
            );

            res.status(200).json({
                message: "Data form ulasan berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/citizen/applications/:id/review
    public static async submitReview(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await CitizenService.submitReview(
                req.user!.userId,
                String(req.params.id),
                req.body
            );

            res.status(201).json({
                message: "Ulasan berhasil dikirim",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/citizen/reviews
    public static async listReviews(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = req.query.page ? Number(req.query.page) : 1;
            const limit = req.query.limit ? Number(req.query.limit) : 10;

            const result = await CitizenService.listReviews(req.user!.userId, { page, limit });

            res.status(200).json({
                message: "Daftar ulasan berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }
}