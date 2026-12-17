import {randomUUID, createHash} from "crypto";
import {UserRole} from "@prisma/client";
import {prisma} from "../../src/config/prisma";
import {AUDIT_CATEGORIES} from "../../src/util/audit-categories";
import {encryptText} from "../../src/util/crypto-helper";

export const ACCOUNT_TEST_PREFIX = "TEST_ACC_OPDES";

export function sha256(value: string): string {
    return createHash("sha256").update(value).digest("hex");
}

export function makeUniqueNik(seed: string): string {
    const hashNum = createHash("sha256").
        update(ACCOUNT_TEST_PREFIX + "_" + seed).
        digest("hex").
        replace(/\D/g, "").
        slice(0, 14).padEnd(14, "1");
    return "51" + hashNum;
}

export async function cleanupAccountTestData(): Promise<void> {
    const testDistrictCodes = [`${ACCOUNT_TEST_PREFIX}_D1`];
    const testVillageCodes = [`${ACCOUNT_TEST_PREFIX}_V1`, `${ACCOUNT_TEST_PREFIX}_V2`];
    const testPrefCodes = [
        `${ACCOUNT_TEST_PREFIX}_NEW_APP`,
        `${ACCOUNT_TEST_PREFIX}_DOC_VAL`,
        `${ACCOUNT_TEST_PREFIX}_SYS_UPD`
    ];

    const testUsers = await prisma.user.findMany({
        where: {
            OR: [
                { email: { startsWith: "test-acc-opdes-" } },
                { username: { startsWith: "test_acc_opdes_" } }
            ]
        },
        select: { id: true }
    });
    const testUserIds = testUsers.map((u) => u.id);

    const testVillages = await prisma.village.findMany({
        where: { code: { in: testVillageCodes } },
        select: { id: true }
    });
    const testVillageIds = testVillages.map((v) => v.id);

    const testPrefs = await prisma.notificationPreference.findMany({
        where: { code: { in: testPrefCodes } },
        select: { id: true }
    });
    const testPrefIds = testPrefs.map((p) => p.id);

    if (testUserIds.length > 0 || testPrefIds.length > 0) {
        await prisma.userNotificationPreference.deleteMany({
            where: {
                OR: [
                    ...(testUserIds.length > 0 ? [{ userId: { in: testUserIds } }] : []),
                    ...(testPrefIds.length > 0 ? [{ preferenceId: { in: testPrefIds } }] : [])
                ]
            }
        });
    }

    if (testUserIds.length > 0) {
        await prisma.userSession.deleteMany({
            where: { userId: { in: testUserIds } }
        });
        await prisma.otpVerification.deleteMany({
            where: { userId: { in: testUserIds } }
        });
        await prisma.operatorVillage.deleteMany({
            where: {
                OR: [
                    { userId: { in: testUserIds } },
                    { assignedBy: { in: testUserIds } }
                ]
            }
        });
        await prisma.auditLog.deleteMany({
            where: { userId: { in: testUserIds } }
        });
        await prisma.user.deleteMany({
            where: { id: { in: testUserIds } }
        });
    }

    if (testPrefIds.length > 0) {
        await prisma.notificationPreference.deleteMany({
            where: { id: { in: testPrefIds } }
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

export async function seedAccountTestFixture() {
    await cleanupAccountTestData();

    const district = await prisma.district.create({
        data: {
            id: randomUUID(),
            code: `${ACCOUNT_TEST_PREFIX}_D1`,
            name: "Kecamatan Test Tabanan"
        }
    });

    const village1 = await prisma.village.create({
        data: {
            id: randomUUID(),
            districtId: district.id,
            code: `${ACCOUNT_TEST_PREFIX}_V1`,
            name: "Desa Test Delod Peken"
        }
    });

    const village2 = await prisma.village.create({
        data: {
            id: randomUUID(),
            districtId: district.id,
            code: `${ACCOUNT_TEST_PREFIX}_V2`,
            name: "Desa Test Kediri"
        }
    });

    const rawNik = "5104052507000001";
    const opdesUser = await prisma.user.create({
        data: {
            id: randomUUID(),
            role: UserRole.OPERATOR_DESA,
            nikEncrypted: encryptText(rawNik),
            nikHash: sha256(`${ACCOUNT_TEST_PREFIX}_opdes_1`),
            username: "test_acc_opdes_1",
            email: "test-acc-opdes-1@example.com",
            phoneNumber: "0812 3456 7890",
            fullName: "I Made Gunawan",
            passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
            villageId: village1.id,
            avatarUrl: "https://example.com/avatars/10.jpg",
            isActive: true
        }
    });

    await prisma.operatorVillage.create({
        data: {
            id: randomUUID(),
            userId: opdesUser.id,
            villageId: village2.id
        }
    });

    const pref1 = await prisma.notificationPreference.create({
        data: {
            id: randomUUID(),
            code: `${ACCOUNT_TEST_PREFIX}_NEW_APP`,
            title: "Notifikasi pengajuan layanan baru",
            targetRole: "OPERATOR_DESA",
            defaultEnabled: true,
            sortOrder: 1,
            isActive: true
        }
    });

    const pref2 = await prisma.notificationPreference.create({
        data: {
            id: randomUUID(),
            code: `${ACCOUNT_TEST_PREFIX}_DOC_VAL`,
            title: "Notifikasi hasil validasi dokumen",
            targetRole: "ALL",
            defaultEnabled: true,
            sortOrder: 2,
            isActive: true
        }
    });

    const pref3 = await prisma.notificationPreference.create({
        data: {
            id: randomUUID(),
            code: `${ACCOUNT_TEST_PREFIX}_SYS_UPD`,
            title: "Notifikasi pembaruan sistem",
            targetRole: "ALL",
            defaultEnabled: false,
            sortOrder: 3,
            isActive: true
        }
    });

    await prisma.userNotificationPreference.create({
        data: {
            id: randomUUID(),
            userId: opdesUser.id,
            preferenceId: pref3.id,
            isEnabled: true
        }
    });

    const now = Date.now();
    await prisma.auditLog.createMany({
        data: [
            {
                id: randomUUID(),
                userId: opdesUser.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                moduleName: "village-operator-auth",
                isSuccess: true,
                description: "Berhasil Masuk Ke Sistem",
                createdAt: new Date(now - 1000 * 60 * 60)
            },
            {
                id: randomUUID(),
                userId: opdesUser.id,
                actionCategory: AUDIT_CATEGORIES.APPLICATION,
                moduleName: "village-operator-application",
                isSuccess: true,
                description: "Permohonan KK Baru",
                createdAt: new Date(now - 1000 * 60 * 60 * 24)
            }
        ]
    });

    return {
        district,
        village1,
        village2,
        opdesUser,
        rawNik,
        preferences: [pref1, pref2, pref3]
    };
}