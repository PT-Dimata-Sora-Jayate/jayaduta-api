
import { Request, Response, NextFunction } from "express";

import {
    getAllVillages,
    getVillageById,
    getVillageByDistrictId,
    createVillage,
    updateVillage,
    removeVillage as removeVillageService
} from "../service/village-service";

import {
    villageQuerySchema,
    createVillageSchema,
    updateVillageSchema
} from "../validation/village-validation";

import { AppError } from "../util/app-error";

// GET VILLAGE ID
const getVillageId = (req: Request): string => {
    const id = req.params.id;

    if (typeof id !== "string" || !id.trim()) {
        throw new AppError("ID desa tidak valid", 400);
    }

    return id;
};

// GET ALL VILLAGES
export const getVillages = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const query = villageQuerySchema.parse(req.query);

        const data = await getAllVillages(query);

        res.status(200).json({
            success: true,
            message: "Berhasil mengambil data desa",
            data
        });
    } catch (error) {
        next(error);
    }
};

// GET VILLAGE DETAIL
export const getVillageDetail = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const id = getVillageId(req);

        const data = await getVillageById(id);

        res.status(200).json({
            success: true,
            message: "Berhasil mengambil detail desa",
            data
        });
    } catch (error) {
        next(error);
    }
};

// CREATE VILLAGE
export const postVillage = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const payload = createVillageSchema.parse(req.body);

        const data = await createVillage(payload);

        res.status(201).json({
            success: true,
            message: "Desa berhasil ditambahkan",
            data
        });
    } catch (error) {
        next(error);
    }
};

// UPDATE VILLAGE
export const putVillage = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const id = getVillageId(req);

        const payload = updateVillageSchema.parse(req.body);

        const data = await updateVillage(id, payload);

        res.status(200).json({
            success: true,
            message: "Desa berhasil diperbarui",
            data
        });
    } catch (error) {
        next(error);
    }
};

// DELETE VILLAGE
export const removeVillage = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const id = getVillageId(req);

        await removeVillageService(id);

        res.status(200).json({
            success: true,
            message: "Desa berhasil dihapus"
        });
    } catch (error) {
        next(error);
    }
};
export const getVillagesByDistrictId = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const districtId = req.params.districtId;

        if (
            typeof districtId !== "string" ||
            !districtId.trim()
        ) {
            throw new AppError(
                "ID kecamatan tidak valid",
                400
            );
        }

        const data = await getVillageByDistrictId(districtId);

        res.status(200).json({
            success: true,
            message: "Berhasil mengambil data desa berdasarkan kecamatan",
            data
        });
    } catch (error) {
        next(error);
    }
};