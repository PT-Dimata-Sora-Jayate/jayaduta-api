import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import * as districtService from "../service/district-service";

// GET PARAM ID
const getParamId = (
    id: string | string[] | undefined
): string | null => {
    if (typeof id !== "string" || !id.trim()) {
        return null;
    }

    return id.trim();
};

// VALIDATE DISTRICT BODY
const validateDistrictBody = (body: any) => {
    const { code, name } = body ?? {};

    if (
        typeof code !== "string" ||
        typeof name !== "string" ||
        !code.trim() ||
        !name.trim()
    ) {
        return {
            valid: false,
            message: "Code and name are required"
        };
    }

    if (code.trim().length > 20 || name.trim().length > 100) {
        return {
            valid: false,
            message: "Code maximum 20 characters and name maximum 100 characters"
        };
    }

    return {
        valid: true,
        data: {
            code: code.trim(),
            name: name.trim()
        }
    };
};

// GET ALL DISTRICTS
export const getAllDistricts = async (
    req: Request,
    res: Response
) => {
    try {
        const data = await districtService.getAllDistricts();

        return res.status(200).json({
            success: true,
            message: "Districts retrieved successfully",
            data
        });
    } catch (error) {
        console.error("Get all districts error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// GET DISTRICT BY ID
export const getDistrictById = async (
    req: Request,
    res: Response
) => {
    try {
        const id = getParamId(req.params.id);

        if (!id) {
            return res.status(400).json({
                success: false,
                message: "Invalid district ID"
            });
        }

        const data = await districtService.getDistrictById(id);

        if (!data) {
            return res.status(404).json({
                success: false,
                message: "District not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "District retrieved successfully",
            data
        });
    } catch (error) {
        console.error("Get district by ID error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// CREATE DISTRICT
export const createDistrict = async (
    req: Request,
    res: Response
) => {
    try {
        const validation = validateDistrictBody(req.body);

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message
            });
        }

        const data = await districtService.createDistrict(
            validation.data!
        );

        return res.status(201).json({
            success: true,
            message: "District created successfully",
            data
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            return res.status(409).json({
                success: false,
                message: "District code already exists"
            });
        }

        console.error("Create district error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// UPDATE DISTRICT
export const updateDistrict = async (
    req: Request,
    res: Response
) => {
    try {
        const id = getParamId(req.params.id);

        if (!id) {
            return res.status(400).json({
                success: false,
                message: "Invalid district ID"
            });
        }

        const validation = validateDistrictBody(req.body);

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message
            });
        }

        const data = await districtService.updateDistrict(
            id,
            validation.data!
        );

        return res.status(200).json({
            success: true,
            message: "District updated successfully",
            data
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2025") {
                return res.status(404).json({
                    success: false,
                    message: "District not found"
                });
            }

            if (error.code === "P2002") {
                return res.status(409).json({
                    success: false,
                    message: "District code already exists"
                });
            }
        }

        console.error("Update district error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// DELETE DISTRICT
export const deleteDistrict = async (
    req: Request,
    res: Response
) => {
    try {
        const id = getParamId(req.params.id);

        if (!id) {
            return res.status(400).json({
                success: false,
                message: "Invalid district ID"
            });
        }

        const data = await districtService.deleteDistrict(id);

        return res.status(200).json({
            success: true,
            message: "District deleted successfully",
            data
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2025") {
                return res.status(404).json({
                    success: false,
                    message: "District not found"
                });
            }

            if (error.code === "P2003") {
                return res.status(409).json({
                    success: false,
                    message: "Cannot delete district because it is still referenced by villages"
                });
            }
        }

        console.error("Delete district error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};
