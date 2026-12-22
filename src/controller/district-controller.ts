import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    getAllDistricts
} from "../service/district-service";

export const getDistricts = async (
    _req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const data = await getAllDistricts();

        res.status(200).json({
            message: "Daftar kecamatan berhasil dimuat",
            data
        });

    } catch (error) {
        next(error);
    }
};
