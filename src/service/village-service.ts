
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../util/app-error";
import {
    CreateVillageInput,
    UpdateVillageInput,
    VillageQueryInput
} from "../validation/village-validation";

const villageSelect = {
    id: true,
    districtId: true,
    code: true,
    name: true,
    createdAt: true,
    updatedAt: true,
    district: {
        select: {
            name: true
        }
    }
} satisfies Prisma.VillageSelect;

const mapVillage = (village: any) => ({
    id: village.id,
    district_id: village.districtId,
    district_name: village.district.name,
    code: village.code,
    name: village.name,
    created_at: village.createdAt.toISOString(),
    updated_at: village.updatedAt.toISOString()
});

const checkDuplicateVillage = async (
    districtId: string,
    name: string,
    excludeId?: string
) => {
    const existing = await prisma.village.findFirst({
        where: {
            districtId,
            name: {
                equals: name,
                mode: "insensitive"
            },
            ...(excludeId ? {
                id: {
                    not: excludeId
                }
            } : {})
        }
    });

    if (existing) {
        throw new AppError(
            "Nama desa sudah terdaftar pada kecamatan tersebut",
            400
        );
    }
};

const checkDuplicateCode = async (
    code: string,
    excludeId?: string
) => {
    const existing = await prisma.village.findFirst({
        where: {
            code,
            ...(excludeId ? {
                id: {
                    not: excludeId
                }
            } : {})
        }
    });

    if (existing) {
        throw new AppError(
            "Kode desa sudah terdaftar",
            400
        );
    }
};

// GET VILLAGES BY DISTRICT ID
export const getVillageByDistrictId = async (
    districtId: string
) => {
    await checkDistrict(districtId);

    const villages = await prisma.village.findMany({
        where: {
            districtId
        },
        select: villageSelect,
        orderBy: {
            name: "asc"
        }
    });

    return villages.map(mapVillage);
};

const checkDistrict = async (districtId: string) => {
    const district = await prisma.district.findUnique({
        where: {
            id: districtId
        }
    });

    if (!district) {
        throw new AppError(
            "Kecamatan tidak ditemukan",
            404
        );
    }

    return district;
};

// GET ALL VILLAGES
export const getAllVillages = async (
    query: VillageQueryInput
) => {
    const villages = await prisma.village.findMany({
        where: {
            ...(query.district_id && {
                districtId: query.district_id
            }),

            ...(query.search && {
                OR: [
                    {
                        name: {
                            contains: query.search,
                            mode: "insensitive"
                        }
                    },
                    {
                        code: {
                            contains: query.search,
                            mode: "insensitive"
                        }
                    }
                ]
            })
        },

        select: villageSelect,

        orderBy: [
            {
                district: {
                    name: "asc"
                }
            },
            {
                name: "asc"
            }
        ]
    });

    return villages.map(mapVillage);
};

// GET VILLAGE BY ID
export const getVillageById = async (id: string) => {
    const village = await prisma.village.findUnique({
        where: {
            id
        },
        select: villageSelect
    });

    if (!village) {
        throw new AppError(
            "Data desa tidak ditemukan",
            404
        );
    }

    return mapVillage(village);
};

// CREATE VILLAGE
export const createVillage = async (
    data: CreateVillageInput
) => {
    await checkDistrict(data.district_id);

    await checkDuplicateCode(data.code);

    await checkDuplicateVillage(
        data.district_id,
        data.name
    );

    try {
        const village = await prisma.village.create({
            data: {
                districtId: data.district_id,
                code: data.code,
                name: data.name
            },
            select: villageSelect
        });

        return mapVillage(village);

    } catch (error) {
        if (
            error instanceof
            Prisma.PrismaClientKnownRequestError
        ) {
            if (error.code === "P2002") {
                throw new AppError(
                    "Kode desa atau nama desa sudah terdaftar",
                    400
                );
            }

            if (error.code === "P2003") {
                throw new AppError(
                    "Kecamatan tidak ditemukan",
                    404
                );
            }
        }

        throw error;
    }
};

// UPDATE VILLAGE
export const updateVillage = async (
    id: string,
    data: UpdateVillageInput
) => {
    const existingVillage = await prisma.village.findUnique({
        where: {
            id
        }
    });

    if (!existingVillage) {
        throw new AppError(
            "Data desa tidak ditemukan",
            404
        );
    }

    await checkDistrict(data.district_id);

    await checkDuplicateCode(data.code, id);

    await checkDuplicateVillage(
        data.district_id,
        data.name,
        id
    );

    try {
        const village = await prisma.village.update({
            where: {
                id
            },

            data: {
                districtId: data.district_id,
                code: data.code,
                name: data.name
            },

            select: villageSelect
        });

        return mapVillage(village);

    } catch (error) {
        if (
            error instanceof
            Prisma.PrismaClientKnownRequestError
        ) {
            if (error.code === "P2002") {
                throw new AppError(
                    "Kode desa atau nama desa sudah terdaftar",
                    400
                );
            }

            if (error.code === "P2003") {
                throw new AppError(
                    "Kecamatan tidak ditemukan",
                    404
                );
            }
        }

        throw error;
    }
};

// DELETE VILLAGE

// DELETE VILLAGE
export const removeVillage = async (id: string) => {
    const existingVillage = await prisma.village.findUnique({
        where: {
            id
        }
    });

    if (!existingVillage) {
        throw new AppError(
            "Data desa tidak ditemukan",
            404
        );
    }

    try {
        await prisma.village.delete({
            where: {
                id
            }
        });

        return true;

    } catch (error) {
        if (
            error instanceof
            Prisma.PrismaClientKnownRequestError
        ) {
            if (error.code === "P2003") {
                throw new AppError(
                    "Desa tidak dapat dihapus karena masih digunakan oleh data lain",
                    409
                );
            }

            if (error.code === "P2025") {
                throw new AppError(
                    "Data desa tidak ditemukan",
                    404
                );
            }
        }

        throw error;
    }
};