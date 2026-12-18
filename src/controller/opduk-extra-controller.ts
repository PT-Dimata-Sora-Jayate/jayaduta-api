import { Request, Response, NextFunction } from "express";
import { OpdukExtraService } from "../service/opduk-extra-service";

export class OpdukExtraController {
    public static async listSiak(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukExtraService.listSiak(req.user!.userId, {
                ...(typeof req.query.search === "string" && req.query.search.trim()
                    ? { search: req.query.search.trim() }
                    : {}),
                ...(typeof req.query.villageId === "string" ? { villageId: req.query.villageId } : {}),
                ...(typeof req.query.serviceId === "string" ? { serviceId: req.query.serviceId } : {}),
                page: req.query.page ? Number(req.query.page) : 1,
                limit: req.query.limit ? Number(req.query.limit) : 10,
            });
            res.status(200).json({
                message: "Daftar berkas SIAK berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async getResultDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.getResultDocuments(
                req.user!.userId,
                String(req.params.id)
            );
            res.status(200).json({
                message: "Daftar dokumen hasil berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async uploadResultDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const slotKey = typeof req.body?.slotKey === "string" ? req.body.slotKey : undefined;
            const data = await OpdukExtraService.uploadResultDocument(
                req.user!.userId,
                String(req.params.id),
                slotKey,
                req.file
            );
            res.status(201).json({
                message: "File berhasil diunggah",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async replaceResultDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.replaceResultDocument(
                req.user!.userId,
                String(req.params.id),
                String(req.params.docId),
                req.file
            );
            res.status(200).json({
                message: "File berhasil diganti",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async forwardApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.forwardApplication(
                req.user!.userId,
                String(req.params.id)
            );
            res.status(200).json({
                message: "Berkas berhasil diteruskan ke bagian operator desa",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async listCompleted(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukExtraService.listCompleted(req.user!.userId, {
                ...(typeof req.query.search === "string" && req.query.search.trim()
                    ? { search: req.query.search.trim() }
                    : {}),
                ...(typeof req.query.villageId === "string" ? { villageId: req.query.villageId } : {}),
                ...(typeof req.query.serviceId === "string" ? { serviceId: req.query.serviceId } : {}),
                ...(typeof req.query.completedFrom === "string"
                    ? { completedFrom: req.query.completedFrom }
                    : {}),
                ...(typeof req.query.completedTo === "string" ? { completedTo: req.query.completedTo } : {}),
                page: req.query.page ? Number(req.query.page) : 1,
                limit: req.query.limit ? Number(req.query.limit) : 10,
            });
            res.status(200).json({
                message: "Daftar permohonan selesai berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async listCorrectionProposals(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await OpdukExtraService.listCorrectionProposals(req.user!.userId, {
                ...(typeof req.query.search === "string" && req.query.search.trim()
                    ? { search: req.query.search.trim() }
                    : {}),
                ...(typeof req.query.villageId === "string" ? { villageId: req.query.villageId } : {}),
                ...(typeof req.query.serviceId === "string" ? { serviceId: req.query.serviceId } : {}),
                ...(typeof req.query.proposedFrom === "string" ? { proposedFrom: req.query.proposedFrom } : {}),
                ...(typeof req.query.proposedTo === "string" ? { proposedTo: req.query.proposedTo } : {}),
                page: req.query.page ? Number(req.query.page) : 1,
                limit: req.query.limit ? Number(req.query.limit) : 10,
            });
            res.status(200).json({
                message: "Daftar usulan perbaikan berhasil diambil",
                data: result.data,
                paging: result.paging,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async getCorrectionDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.getCorrectionDetail(
                req.user!.userId,
                String(req.params.id)
            );
            res.status(200).json({
                message: "Data perbaikan berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async submitCorrection(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const rawFormData = typeof req.body?.formData === "string" ? req.body.formData : undefined;
            const files = Array.isArray(req.files) ? req.files : [];
            const data = await OpdukExtraService.submitCorrection(
                req.user!.userId,
                String(req.params.id),
                rawFormData,
                files
            );
            res.status(200).json({
                message: "Berkas berhasil diperbaiki dan dapat diproses SIAK",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async getReports(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const period = String(req.query.period) as "TODAY" | "WEEK" | "MONTH" | "YEAR";
            const data = await OpdukExtraService.getReports(req.user!.userId, {
                period,
                ...(typeof req.query.serviceId === "string" ? { serviceId: req.query.serviceId } : {}),
                ...(typeof req.query.villageId === "string" ? { villageId: req.query.villageId } : {}),
            });
            res.status(200).json({
                message: "Laporan berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async exportReports(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const period = String(req.query.period) as "TODAY" | "WEEK" | "MONTH" | "YEAR";
            const csv = await OpdukExtraService.exportReportsCsv(req.user!.userId, {
                period,
                ...(typeof req.query.serviceId === "string" ? { serviceId: req.query.serviceId } : {}),
                ...(typeof req.query.villageId === "string" ? { villageId: req.query.villageId } : {}),
            });
            res.setHeader("Content-Type", "text/csv; charset=utf-8");
            res.setHeader("Content-Disposition", `attachment; filename="laporan-dukcapil-${period.toLowerCase()}.csv"`);
            res.status(200).send(csv);
        } catch (error) {
            next(error);
        }
    }

    public static async getAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.getAccount(req.user!.userId);
            res.status(200).json({
                message: "Data akun berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async updateAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userAgent = req.header("user-agent");
            const data = await OpdukExtraService.updateAccount(
                req.user!.userId,
                (req.body ?? {}) as Record<string, unknown>,
                req.file,
                {
                    ...(req.ip ? { ipAddress: req.ip } : {}),
                    ...(userAgent ? { userAgent } : {}),
                }
            );
            res.status(200).json({
                message: "Profil berhasil diperbarui",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async getNotificationPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.getNotificationPreferences(req.user!.userId);
            res.status(200).json({
                message: "Preferensi notifikasi berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async updateNotificationPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const data = await OpdukExtraService.updateNotificationPreferences(req.user!.userId, req.body);
            res.status(200).json({
                message: "Preferensi notifikasi berhasil disimpan",
                data,
            });
        } catch (error) {
            next(error);
        }
    }

    public static async getActivityLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const limit = req.query.limit ? Number(req.query.limit) : 5;
            const data = await OpdukExtraService.getActivityLogs(req.user!.userId, limit);
            res.status(200).json({
                message: "Riwayat aktivitas berhasil diambil",
                data,
            });
        } catch (error) {
            next(error);
        }
    }
}