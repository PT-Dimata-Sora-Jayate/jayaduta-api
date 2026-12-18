import { Request, Response, NextFunction } from "express";
import { OpdukService } from "../service/opduk-service";

function parseListQuery(req: Request) {
    return {
        ...(typeof req.query.search === "string" && req.query.search.trim()
            ? { search: req.query.search.trim() }
            : {}),
        ...(typeof req.query.villageId === "string" ? { villageId: req.query.villageId } : {}),
        ...(typeof req.query.serviceId === "string" ? { serviceId: req.query.serviceId } : {}),
        ...(typeof req.query.dateFrom === "string" ? { dateFrom: req.query.dateFrom } : {}),
        ...(typeof req.query.dateTo === "string" ? { dateTo: req.query.dateTo } : {}),
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 10,
        ...(req.query.sort === "asc" || req.query.sort === "desc"
            ? { sort: req.query.sort as "asc" | "desc" }
            : {}),
    };
}

export class OpdukController {
    // GET /api/v1/opduk/dashboard
    public static async getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukService.getDashboard(req.user!.userId);
            res.status(200).json({
                message: "Data dashboard berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/opduk/applications/queue
    public static async listQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukService.listQueue(req.user!.userId, parseListQuery(req));
            res.status(200).json({
                message: "Daftar pengajuan layanan berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/opduk/applications/revisions
    public static async listRevisions(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukService.listRevisions(req.user!.userId, parseListQuery(req));
            res.status(200).json({
                message: "Daftar berkas perlu revisi berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/opduk/applications/validated
    public static async listValidated(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukService.listValidated(req.user!.userId, parseListQuery(req));
            res.status(200).json({
                message: "Daftar berkas tervalidasi berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/opduk/applications/:id
    public static async getApplicationDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userAgent = req.header("user-agent");
            const data = await OpdukService.getApplicationDetail(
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

    // POST /api/v1/opduk/applications/:id/review
    public static async reviewApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukService.reviewApplication(
                req.user!.userId,
                String(req.params.id),
                req.body
            );
            res.status(200).json({
                message: result.message,
                data: result.data,
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/opduk/applications/:id/process-siak
    public static async processSiak(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukService.processSiak(req.user!.userId, String(req.params.id));
            res.status(200).json({
                message: "Berkas masuk ke proses SIAK",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/opduk/documents/:docId/preview
    public static async previewDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userAgent = req.header("user-agent");
            const data = await OpdukService.previewDocument(
                req.user!.userId,
                String(req.params.docId),
                {
                    ...(req.ip ? { ipAddress: req.ip } : {}),
                    ...(userAgent ? { userAgent } : {}),
                }
            );
            res.status(200).json({
                message: "Pratinjau dokumen berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    // GET /api/v1/opduk/documents/:docId/download
    public static async downloadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userAgent = req.header("user-agent");
            const file = await OpdukService.getDocumentForDownload(
                req.user!.userId,
                String(req.params.docId),
                {
                    ...(req.ip ? { ipAddress: req.ip } : {}),
                    ...(userAgent ? { userAgent } : {}),
                }
            );
            res.download(file.filePath, file.fileName);
        } catch (error) {
            next(error);
        }
    }
}