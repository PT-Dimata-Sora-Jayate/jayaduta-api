import { Request, Response, NextFunction } from "express";
import { AppError } from "../util/app-error";
import {
    GetApplicationsQueueQuery,
    GetServiceListQuery,
    VillageOperatorService
} from "../service/village-operator-service";
import {logger} from "../util/logger";

export class VillageOperatorController {
    static async getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            if(!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const data = await VillageOperatorService.getDashboard(req.user.userId);

            res.status(200).json({
                message: "Data dashboard operator desa berhasil dimuat",
                data
            });
        } catch(error){
            next(error);
        }
    }

    static async getAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if(!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const data = await VillageOperatorService.getAccountSettings(req.user.userId);

            res.status(200).json({
                message: "Data pengaturan akun berhasil dimuat",
                data
            });
        } catch(error){
            next(error);
        }
    }

    static async updateAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if(!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const body = (req.body ?? {}) as {
                email?: string;
                phone_number?: string;
                ipAddress?: string;
                deviceInfo?: string;
            };

            const data = await VillageOperatorService.updateAccountProfile(req.user.userId, {
                email: String(body.email ?? ""),
                phoneNumber: String(body.phone_number ?? ""),
                avatarFile: req.file ? {
                    filename: req.file.filename,
                    path: req.file.path
                } : null,
                ipAddress: body.ipAddress ?? req.ip ?? null,
                userAgent: body.deviceInfo ?? req.header("user-agent") ?? null
            });

            res.status(200).json({
                message: "Profil akun berhasil diperbarui",
                data
            });
        } catch (error){
            next(error);
        }
    }

    static async updateNotificationPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if (!req.user?.userId) {
                return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));
            }

            const body = (req.body ?? {}) as {
                preferences: {
                    preference_id: string
                    is_enabled: boolean
                }
            };

            const data = await VillageOperatorService.updateNotificationPreference(
                req.user.userId,
                {
                    preferenceId: body.preferences.preference_id,
                    isEnabled: body.preferences.is_enabled,
                    ipAddress: req.ip ?? null,
                    userAgent: req.header("user-agent") ?? null
                }
            );

            res.status(200).json({
                message: "Preferensi notifikasi berhasil diperbarui",
                data
            });
        } catch (error) {
            next(error);
        }
    }

    static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if(!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const body = (req.body ?? {}) as {
                refresh_token?: string
            };

            await VillageOperatorService.logout(req.user.userId, {
                sessionId: req.user.sessionId ?? null,
                refreshToken: body.refresh_token ?? null,
                ipAddress: req.ip ?? null,
                userAgent: req.header("user-agent") ?? null
            });

            res.status(200).json({
                message: "Berhasil keluar dari sistem",
                data: null
            });
        }catch(error){
            next(error);
        }
    }

    static async getApplicationsQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if (!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const query = (req.query ?? {}) as {
                search?: string
                service_id?: string
                submission_date?: string
                page?: number
                size?: number
            };

            const queueQuery: GetApplicationsQueueQuery = {
                page: Number(query.page ?? 1),
                size: Number(query.size ?? 15),
                ...(query.search !== undefined ? { search: query.search } : {}),
                ...(query.service_id !== undefined ? { serviceId: query.service_id } : {}),
                ...(query.submission_date !== undefined ? { submissionDate: query.submission_date } : {})
            };

            const result = await VillageOperatorService.getApplicationsQueue(
                req.user.userId,
                queueQuery
            );

            res.status(200).json({
                message: "Daftar antrean permohonan berhasil dimuat",
                data: result.data,
                paging: result.paging
            });
        } catch (error) {
            next(error);
        }
    }

    static async getServiceList(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if(!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const rawParentOnly: unknown = req.query?.parent_only;
            let parentOnly = true;

            if (typeof rawParentOnly === "boolean") parentOnly = rawParentOnly;
            else if (typeof rawParentOnly === "string") {
                const normalized = rawParentOnly.trim().toLowerCase();
                if (normalized === "false" || normalized === "0") parentOnly = false;
                else if (normalized === "true" || normalized === "1") parentOnly = true;
            }

            const parsedPage = Number.parseInt(String(req.query?.page ?? 1), 10);
            const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

            const parsedSize = Number.parseInt(String(req.query?.size ?? 8), 10);
            const size = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 8;

            const rawSearch = req.query?.search;
            const search = typeof rawSearch === "string" ? rawSearch.trim() : undefined;

            const serviceQuery: GetServiceListQuery = {
                parent_only: parentOnly,
                page,
                size,
                ...(search ? { search } : {})
            };

            const result = await VillageOperatorService.getServiceList(req.user.userId, serviceQuery);

            res.status(200).json({
                message: "Daftar layanan kependudukan berhasil dimuat",
                data: result.data,
                paging: result.paging
            });
        }catch(error){
            logger.error("Ada error di VillageOperatorController.getServiceList() : " + error);
            next(error);
        }
    }

    static async getSubServices(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if(!req.user?.userId) return next(new AppError("Sesi telah berakhir. Silahkan login kembali", 401));

            const {serviceId} = req.params;
            if(!serviceId || Array.isArray(serviceId)) return next(new AppError("ID layanan wajib diisi", 400));

            const data = await VillageOperatorService.getSubServices(req.user.userId, serviceId);

            res.status(200).json({
                message: "Daftar sub-layanan berhasil dimuat",
                data
            });
        } catch(error){
            logger.error("Error di VillageOperatorController.getSubServices()", { error });
            next(error);
        }
    }
}