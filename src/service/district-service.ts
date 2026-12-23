
import { prisma } from "../config/prisma";

interface CreateDistrictDto {
    code: string;
    name: string;
}

interface UpdateDistrictDto {
    code: string;
    name: string;
}

// GET ALL DISTRICTS
export const getAllDistricts = async () => {
    const districts = await prisma.district.findMany({
        select: {
            id: true,
            code: true,
            name: true
        },
        orderBy: {
            name: "asc"
        }
    });

    return districts.map((district) => ({
        id: district.id,
        code: district.code,
        name: district.name
    }));
};

// GET DISTRICT BY ID
export const getDistrictById = async (id: string) => {
    return await prisma.district.findUnique({
        where: { id },
        select: {
            id: true,
            code: true,
            name: true,
            createdAt: true,
            updatedAt: true
        }
    });
};

// CREATE DISTRICT
export const createDistrict = async (data: CreateDistrictDto) => {
    return await prisma.district.create({
        data: {
            code: data.code.trim(),
            name: data.name.trim(),
            updatedAt: new Date()
        },
        select: {
            id: true,
            code: true,
            name: true
        }
    });
};

// UPDATE DISTRICT
export const updateDistrict = async (
    id: string,
    data: UpdateDistrictDto
) => {
    return await prisma.district.update({
        where: { id },
        data: {
            code: data.code.trim(),
            name: data.name.trim(),
            updatedAt: new Date()
        },
        select: {
            id: true,
            code: true,
            name: true
        }
    });
};

// DELETE DISTRICT
export const deleteDistrict = async (id: string) => {
    return await prisma.district.delete({
        where: { id },
        select: {
            id: true,
            code: true,
            name: true
        }
    });
};
