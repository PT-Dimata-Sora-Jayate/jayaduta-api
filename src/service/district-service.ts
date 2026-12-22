
import { prisma } from "../config/prisma";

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
