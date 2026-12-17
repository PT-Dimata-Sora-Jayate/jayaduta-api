import { Request, Response, NextFunction } from "express";
import { AppError } from "../util/app-error";
import { VillageOperatorService } from "../service/village-operator-service";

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
}