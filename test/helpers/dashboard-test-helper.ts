import {randomUUID, createHash} from "crypto";

import {ApplicationStatus, PrintStatus, UserRole} from "@prisma/client";
import {prisma} from "../../src/config/prisma";

export const TEST_PREFIX = "TEST_DASH_OPDES";

export function sha256(value: string): string {
    return createHash("sha256").update(value).digest("hex");
}

export function makeUniqueNik(seed: string): string {
    const hashNum = createHash("sha256").
        update(`${TEST_PREFIX}_${seed}`).
        digest("hex").
        replace(/\D/g, "").
        slice(0, 14).
        padEnd(14, "1");

    return `51${hashNum}`;
}

export async function cleanupDashboardTestData(): Promise<void> {
    const testServiceCodes = [
        `${TEST_PREFIX}_SRV_1`,
        `${TEST_PREFIX}_SRV_2`,
        `${TEST_PREFIX}_SRV_3`,
        `${TEST_PREFIX}_SRV_INACTIVE`
    ];

    const testDistrictCodes = [`${TEST_PREFIX}_D1`];
    const testVillageCodes = [`${TEST_PREFIX}_V1`, `${TEST_PREFIX}_V2`];

    const testUsers = await prisma.user.findMany({
        where: {
            OR: [
                {email: {startsWith: "test-dash-opdes-"}},
                {username: {startsWith: "test_dash_opdes_"}}
            ]
        },
        select: {id: true}
    });
    const testUserIds = testUsers.map(u => u.id);

    const testServices = await prisma.service.findMany({
        where: {
            code: {
                in: testServiceCodes
            }
        },
        select: {id: true}
    });
    const testServiceIds = testServices.map(s => s.id);

    const testVillages = await prisma.village.findMany({
        where: {
            code: {
                in: testVillageCodes
            }
        },
        select: {id: true}
    });
    const testVillageIds = testVillages.map(v => v.id);

    // Hapus applications milik test service / village / user / ticket test
    const testApplications = await prisma.application.findMany({
        where: {
            OR: [
                {ticketNumber: {startsWith: "REG-TEST-DASH-"}},
                ...(testServiceIds.length > 0 ? [{serviceId: {in: testServiceIds}}] : []),
                ...(testVillageIds.length > 0 ? [{villageId: {in: testVillageIds}}] : []),
                ...(testUserIds.length > 0 ? [
                    {submittedByOpdesId: {in: testUserIds}},
                    {citizenUserId: {in: testUserIds}}
                ] : [])
            ]
        },
        select: {id: true}
    });
    const testApplicationIds = testApplications.map(a => a.id);

    if(testApplicationIds.length > 0) {
        await prisma.applicationStatusLog.deleteMany({
            where: {
                applicationId: {
                    in: testApplicationIds
                }
            }
        });

        await prisma.applicationDocument.deleteMany({
            where: {
                applicationId: {
                    in: testApplicationIds
                }
            }
        });

        await prisma.applicationFieldRevision.deleteMany({
            where: {
                applicationId: {
                    in: testApplicationIds
                }
            }
        });
        await prisma.applicationSurvey.deleteMany({
            where: {
                applicationId: {
                    in: testApplicationIds
                }
            }
        });

        await prisma.application.deleteMany({
            where: {
                id: {
                    in: testApplicationIds
                }
            }
        });
    }

    if(testUserIds.length > 0) {
        await prisma.userSession.deleteMany({
            where: {
                userId: {
                    in: testUserIds
                }
            }
        })

        await prisma.otpVerification.deleteMany({
            where: {
                userId: {
                    in: testUserIds
                }
            }
        });

        await prisma.operatorVillage.deleteMany({
            where: {
                OR: [
                    {userId: {in: testUserIds}},
                    {assignedBy: {in: testUserIds}}
                ]
            }
        });

        await prisma.auditLog.deleteMany({
            where: {
                userId: {
                    in: testUserIds
                }
            }
        });

        await prisma.user.deleteMany({
            where: {
                id: {
                    in: testUserIds
                }
            }
        });
    }

    if (testServiceIds.length > 0) {
        await prisma.serviceRequirement.deleteMany({
            where: { serviceId: { in: testServiceIds } }
        });
        await prisma.serviceFormField.deleteMany({
            where: { serviceId: { in: testServiceIds } }
        });
        await prisma.service.deleteMany({
            where: { id: { in: testServiceIds } }
        });
    }

    if (testVillageIds.length > 0) {
        await prisma.village.deleteMany({
            where: { id: { in: testVillageIds } }
        });
    }

    await prisma.district.deleteMany({
        where: { code: { in: testDistrictCodes } }
    });
}

export async function seedDashboardTestFixture() {
    await cleanupDashboardTestData();

    const district = await prisma.district.create({
        data: {
            id: randomUUID(),
            code: `${TEST_PREFIX}_D1`,
            name: "Kecamatan Test Tabanan"
        }
    });

    const village1 = await prisma.village.create({
        data: {
            id: randomUUID(),
            districtId: district.id,
            code: `${TEST_PREFIX}_V1`,
            name: "Desa Test Delod Peken"
        }
    });

    const village2 = await prisma.village.create({
        data: {
            id: randomUUID(),
            districtId: district.id,
            code: `${TEST_PREFIX}_V2`,
            name: "Desa Test Kediri"
        }
    });

    const nikOpdes = makeUniqueNik("opdes_1");
    const nikOtherOpdes = makeUniqueNik("opdes_2");
    const nikCitizen = makeUniqueNik("citizen_1");

    const opdesUser = await prisma.user.create({
        data: {
            id: randomUUID(),
            role: UserRole.OPERATOR_DESA,
            nikEncrypted: `enc:${nikOpdes}`,
            nikHash: sha256(nikOpdes),
            username: "test_dash_opdes_1",
            email: "test-dash-opdes-1@example.com",
            phoneNumber: "081234500001",
            fullName: "I Made Test Opdes",
            passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
            villageId: village1.id,
            isActive: true
        }
    });

    const otherOpdesUser = await prisma.user.create({
        data: {
            id: randomUUID(),
            role: UserRole.OPERATOR_DESA,
            nikEncrypted: `enc:${nikOtherOpdes}`,
            nikHash: sha256(nikOtherOpdes),
            username: "test_dash_opdes_2",
            email: "test-dash-opdes-2@example.com",
            phoneNumber: "081234500002",
            fullName: "I Ketut Test Opdes Lain",
            passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
            villageId: village2.id,
            isActive: true
        }
    });

    await prisma.operatorVillage.create({
        data: {
            id: randomUUID(),
            userId: opdesUser.id,
            villageId: village1.id
        }
    });

    const service1 = await prisma.service.create({
        data: {
            id: randomUUID(),
            code: `${TEST_PREFIX}_SRV_1`,
            name: "Kartu Keluarga Test",
            category: "Dokumen Keluarga",
            description: "Layanan KK test",
            isActive: true
        }
    });

    const service2 = await prisma.service.create({
        data: {
            id: randomUUID(),
            code: `${TEST_PREFIX}_SRV_2`,
            name: "Akta Kelahiran Test",
            category: "Pencatatan Sipil",
            description: "Layanan Akta Kelahiran test",
            isActive: true
        }
    });

    const service3 = await prisma.service.create({
        data: {
            id: randomUUID(),
            code: `${TEST_PREFIX}_SRV_3`,
            name: "Pindah Datang Test",
            category: "Perpindahan Penduduk",
            description: "Layanan Pindah Datang test",
            isActive: true
        }
    });

    await prisma.service.create({
        data: {
            id: randomUUID(),
            code: `${TEST_PREFIX}_SRV_INACTIVE`,
            name: "Layanan Nonaktif Test",
            category: "Arsip",
            description: "Tidak boleh muncul",
            isActive: false
        }
    });

    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // 1. Baru hari ini (DIPROSES_DUKCAPIL)
    await prisma.application.create({
        data: {
            id: randomUUID(),
            ticketNumber: `REG-TEST-DASH-001-${Date.now()}`,
            serviceId: service1.id,
            villageId: village1.id,
            submittedByOpdesId: opdesUser.id,
            applicantNikEncrypted: `enc:${nikCitizen}`,
            applicantNikHash: sha256(nikCitizen),
            applicantName: "Warga Satu",
            formData: { notes: "test" },
            selfieFilePath: "/uploads/test/selfie-1.jpg",
            status: ApplicationStatus.DIPROSES_DUKCAPIL,
            printStatus: PrintStatus.BELUM_CETAK,
            createdAt: now
        }
    });

    // 2. Kemarin, PERLU_REVISI
    await prisma.application.create({
        data: {
            id: randomUUID(),
            ticketNumber: `REG-TEST-DASH-002-${Date.now()}`,
            serviceId: service2.id,
            villageId: village1.id,
            submittedByOpdesId: opdesUser.id,
            applicantNikEncrypted: `enc:${nikCitizen}`,
            applicantNikHash: sha256(nikCitizen),
            applicantName: "Warga Dua",
            formData: { notes: "test" },
            selfieFilePath: "/uploads/test/selfie-2.jpg",
            status: ApplicationStatus.PERLU_REVISI,
            printStatus: PrintStatus.BELUM_CETAK,
            createdAt: yesterday
        }
    });

    // 3. Kemarin, SELESAI + SIAP_CETAK
    await prisma.application.create({
        data: {
            id: randomUUID(),
            ticketNumber: `REG-TEST-DASH-003-${Date.now()}`,
            serviceId: service3.id,
            villageId: village1.id,
            submittedByOpdesId: opdesUser.id,
            applicantNikEncrypted: `enc:${nikCitizen}`,
            applicantNikHash: sha256(nikCitizen),
            applicantName: "Warga Tiga",
            formData: { notes: "test" },
            selfieFilePath: "/uploads/test/selfie-3.jpg",
            status: ApplicationStatus.SELESAI,
            printStatus: PrintStatus.SIAP_CETAK,
            createdAt: yesterday
        }
    });

    // 4. Milik operator lain di desa lain (tidak boleh ikut terhitung di opdesUser)
    await prisma.application.create({
        data: {
            id: randomUUID(),
            ticketNumber: `REG-TEST-DASH-999-${Date.now()}`,
            serviceId: service1.id,
            villageId: village2.id,
            submittedByOpdesId: otherOpdesUser.id,
            applicantNikEncrypted: `enc:${nikCitizen}`,
            applicantNikHash: sha256(nikCitizen),
            applicantName: "Warga Desa Lain",
            formData: { notes: "test" },
            selfieFilePath: "/uploads/test/selfie-999.jpg",
            status: ApplicationStatus.SELESAI,
            printStatus: PrintStatus.SIAP_CETAK,
            createdAt: now
        }
    });

    return {
        district,
        village1,
        village2,
        opdesUser,
        otherOpdesUser,
        services: [service1, service2, service3]
    };
}