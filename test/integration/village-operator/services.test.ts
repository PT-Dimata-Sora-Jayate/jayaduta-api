import { randomUUID } from "crypto";
import request from "supertest";
import { UserRole } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { generateAccessToken } from "../../../src/util/jwt";
import { sha256 } from "../../helpers/account-test-helper";
import { encryptText } from "../../../src/util/crypto-helper";

const TEST_PREFIX = "TEST_SVC_OPDES_";
const TEST_PREFIX_2 = "TEST_SUBSVC_OPDES_";

interface SeededFixture {
    opdesId: string;
    opdukId: string;
    citizenId: string;
    opdesSessionId: string;
    opdukSessionId: string;
    opdesToken: string;
    opdukToken: string;
    citizenToken: string;
    parentServiceId: string;
    inactiveParentServiceId: string;
    childServiceId: string;
    inactiveChildServiceId: string;
}

interface SeededFixtureSubService {
    opdesId: string;
    opdukId: string;
    citizenId: string;
    opdesSessionId: string;
    opdukSessionId: string;
    opdesToken: string;
    opdukToken: string;
    citizenToken: string;
    parentServiceId: string;
    emptyParentServiceId: string;
    inactiveParentServiceId: string;
    childAId: string;
    childBId: string;
    inactiveChildId: string;
}

async function cleanupServiceTestData(): Promise<void> {
    const codes = [
        `${TEST_PREFIX}KK`,
        `${TEST_PREFIX}AK`,
        `${TEST_PREFIX}AK_CHILD_1`,
        `${TEST_PREFIX}AK_CHILD_OFF`,
        `${TEST_PREFIX}OFF`
    ];

    await prisma.service.deleteMany({
        where: { code: { in: codes } }
    });

    const emails = [
        "test-svc-opdes@example.com",
        "test-svc-opduk@example.com",
        "test-svc-citizen@example.com"
    ];

    const users = await prisma.user.findMany({
        where: { email: { in: emails } },
        select: { id: true }
    });
    const userIds = users.map((u) => u.id);

    if (userIds.length > 0) {
        await prisma.userSession.deleteMany({
            where: { userId: { in: userIds } }
        });
        await prisma.user.deleteMany({
            where: { id: { in: userIds } }
        });
    }
}

async function seedServiceTestFixture(): Promise<SeededFixture> {
    await cleanupServiceTestData();

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);

    const opdesId = randomUUID();
    const opdukId = randomUUID();
    const citizenId = randomUUID();

    await prisma.user.createMany({
        data: [
            {
                id: opdesId,
                role: UserRole.OPERATOR_DESA,
                nikEncrypted: encryptText("5104050101900001"),
                nikHash: sha256(`${TEST_PREFIX}nik_opdes`),
                username: `${TEST_PREFIX}opdes`,
                email: "test-svc-opdes@example.com",
                phoneNumber: "081900000001",
                fullName: "Operator Desa Test",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            },
            {
                id: opdukId,
                role: UserRole.OPERATOR_DUKCAPIL,
                nikEncrypted: encryptText("5104050101900002"),
                nikHash: sha256(`${TEST_PREFIX}nik_opduk`),
                username: `${TEST_PREFIX}opduk`,
                email: "test-svc-opduk@example.com",
                phoneNumber: "081900000002",
                fullName: "Operator Dukcapil Test",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            },
            {
                id: citizenId,
                role: UserRole.MASYARAKAT,
                nikEncrypted: encryptText("5104050101900003"),
                nikHash: sha256(`${TEST_PREFIX}nik_citizen`),
                email: "test-svc-citizen@example.com",
                phoneNumber: "081900000003",
                fullName: "Warga Test",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            }
        ]
    });

    const opdesSessionId = randomUUID();
    const opdukSessionId = randomUUID();

    await prisma.userSession.createMany({
        data: [
            {
                id: opdesSessionId,
                userId: opdesId,
                deviceFingerprint: "fp-opdes-test",
                refreshTokenHash: sha256(`${TEST_PREFIX}rt_opdes`),
                isDeviceTrusted: true,
                expiresAt,
                updatedAt: now
            },
            {
                id: opdukSessionId,
                userId: opdukId,
                deviceFingerprint: "fp-opduk-test",
                refreshTokenHash: sha256(`${TEST_PREFIX}rt_opduk`),
                isDeviceTrusted: true,
                expiresAt,
                updatedAt: now
            }
        ]
    });

    const parentServiceId = randomUUID();
    const inactiveParentServiceId = randomUUID();
    const childServiceId = randomUUID();
    const inactiveChildServiceId = randomUUID();

    await prisma.service.create({
        data: {
            id: randomUUID(),
            code: `${TEST_PREFIX}KK`,
            name: "Kartu Keluarga Test",
            description: "Pelayanan Penerbitan Kartu Keluarga Test",
            isActive: true
        }
    });

    await prisma.service.create({
        data: {
            id: parentServiceId,
            code: `${TEST_PREFIX}AK`,
            name: "Akta Kelahiran Test",
            description: "Pelayanan Penerbitan Surat Keterangan Kelahiran Test",
            isActive: true
        }
    });

    await prisma.service.create({
        data: {
            id: inactiveParentServiceId,
            code: `${TEST_PREFIX}OFF`,
            name: "Layanan Nonaktif Test",
            description: "Tidak boleh muncul di daftar aktif",
            isActive: false
        }
    });

    await prisma.service.create({
        data: {
            id: childServiceId,
            parentId: parentServiceId,
            code: `${TEST_PREFIX}AK_CHILD_1`,
            name: "Akta Kelahiran Anak Ayah dan Ibu Test",
            description: "Sub-layanan aktif",
            isActive: true
        }
    });

    await prisma.service.create({
        data: {
            id: inactiveChildServiceId,
            parentId: parentServiceId,
            code: `${TEST_PREFIX}AK_CHILD_OFF`,
            name: "Akta Kelahiran Nonaktif Test",
            description: "Sub-layanan nonaktif",
            isActive: false
        }
    });

    const opdesToken = generateAccessToken({
        userId: opdesId,
        role: UserRole.OPERATOR_DESA,
        sessionId: opdesSessionId
    });

    const opdukToken = generateAccessToken({
        userId: opdukId,
        role: UserRole.OPERATOR_DUKCAPIL,
        sessionId: opdukSessionId
    });

    const citizenToken = generateAccessToken({
        userId: citizenId,
        role: UserRole.MASYARAKAT
    });

    return {
        opdesId,
        opdukId,
        citizenId,
        opdesSessionId,
        opdukSessionId,
        opdesToken,
        opdukToken,
        citizenToken,
        parentServiceId: parentServiceId,
        inactiveParentServiceId,
        childServiceId,
        inactiveChildServiceId
    };
}

async function cleanupSubServiceTestData(): Promise<void> {
    const codes = [
        `${TEST_PREFIX_2}AK_A`,
        `${TEST_PREFIX_2}AK_B`,
        `${TEST_PREFIX_2}AK_OFF`,
        `${TEST_PREFIX_2}AK`,
        `${TEST_PREFIX_2}EMPTY`,
        `${TEST_PREFIX_2}OFF`
    ];

    await prisma.service.deleteMany({
        where: { code: { in: codes } }
    });

    const emails = [
        "test-subsvc-opdes@example.com",
        "test-subsvc-opduk@example.com",
        "test-subsvc-citizen@example.com"
    ];

    const users = await prisma.user.findMany({
        where: { email: { in: emails } },
        select: { id: true }
    });
    const userIds = users.map((u) => u.id);

    if (userIds.length > 0) {
        await prisma.userSession.deleteMany({
            where: { userId: { in: userIds } }
        });
        await prisma.user.deleteMany({
            where: { id: { in: userIds } }
        });
    }
}

async function seedSubServiceTestFixture(): Promise<SeededFixtureSubService> {
    await cleanupSubServiceTestData();

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);

    const opdesId = randomUUID();
    const opdukId = randomUUID();
    const citizenId = randomUUID();

    await prisma.user.createMany({
        data: [
            {
                id: opdesId,
                role: UserRole.OPERATOR_DESA,
                nikEncrypted: encryptText("5104050101910001"),
                nikHash: sha256(`${TEST_PREFIX}nik_opdes`),
                username: `${TEST_PREFIX}opdes`,
                email: "test-subsvc-opdes@example.com",
                phoneNumber: "081910000001",
                fullName: "Operator Desa Sub Test",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            },
            {
                id: opdukId,
                role: UserRole.OPERATOR_DUKCAPIL,
                nikEncrypted: encryptText("5104050101910002"),
                nikHash: sha256(`${TEST_PREFIX}nik_opduk`),
                username: `${TEST_PREFIX}opduk`,
                email: "test-subsvc-opduk@example.com",
                phoneNumber: "081910000002",
                fullName: "Operator Dukcapil Sub Test",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            },
            {
                id: citizenId,
                role: UserRole.MASYARAKAT,
                nikEncrypted: encryptText("5104050101910003"),
                nikHash: sha256(`${TEST_PREFIX}nik_citizen`),
                email: "test-subsvc-citizen@example.com",
                phoneNumber: "081910000003",
                fullName: "Warga Sub Test",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            }
        ]
    });

    const opdesSessionId = randomUUID();
    const opdukSessionId = randomUUID();

    await prisma.userSession.createMany({
        data: [
            {
                id: opdesSessionId,
                userId: opdesId,
                deviceFingerprint: "fp-subsvc-opdes",
                refreshTokenHash: sha256(`${TEST_PREFIX}rt_opdes`),
                isDeviceTrusted: true,
                expiresAt,
                updatedAt: now
            },
            {
                id: opdukSessionId,
                userId: opdukId,
                deviceFingerprint: "fp-subsvc-opduk",
                refreshTokenHash: sha256(`${TEST_PREFIX}rt_opduk`),
                isDeviceTrusted: true,
                expiresAt,
                updatedAt: now
            }
        ]
    });

    const parentServiceId = randomUUID();
    const emptyParentServiceId = randomUUID();
    const inactiveParentServiceId = randomUUID();
    const childAId = randomUUID();
    const childBId = randomUUID();
    const inactiveChildId = randomUUID();

    await prisma.service.createMany({
        data: [
            {
                id: parentServiceId,
                code: `${TEST_PREFIX_2}AK`,
                name: "Akta Kelahiran Test",
                description: "Layanan induk aktif",
                isActive: true
            },
            {
                id: emptyParentServiceId,
                code: `${TEST_PREFIX_2}EMPTY`,
                name: "Layanan Tanpa Sub Test",
                description: "Layanan induk aktif tanpa sub-layanan",
                isActive: true
            },
            {
                id: inactiveParentServiceId,
                code: `${TEST_PREFIX_2}OFF`,
                name: "Layanan Nonaktif Test",
                description: "Layanan induk nonaktif",
                isActive: false
            }
        ]
    });

    await prisma.service.createMany({
        data: [
            {
                id: childAId,
                parentId: parentServiceId,
                code: `${TEST_PREFIX_2}AK_A`,
                name: "Akta Kelahiran Anak Ayah dan Ibu Test",
                description: "Sub-layanan A",
                isActive: true
            },
            {
                id: childBId,
                parentId: parentServiceId,
                code: `${TEST_PREFIX_2}AK_B`,
                name: "Akta Kelahiran Anak Seorang Ibu Test",
                description: "Sub-layanan B",
                isActive: true
            },
            {
                id: inactiveChildId,
                parentId: parentServiceId,
                code: `${TEST_PREFIX_2}AK_OFF`,
                name: "Sub-layanan Nonaktif Test",
                description: "Tidak boleh muncul",
                isActive: false
            }
        ]
    });

    const opdesToken = generateAccessToken({
        userId: opdesId,
        role: UserRole.OPERATOR_DESA,
        sessionId: opdesSessionId
    });

    const opdukToken = generateAccessToken({
        userId: opdukId,
        role: UserRole.OPERATOR_DUKCAPIL,
        sessionId: opdukSessionId
    });

    const citizenToken = generateAccessToken({
        userId: citizenId,
        role: UserRole.MASYARAKAT
    });

    return {
        opdesId,
        opdukId,
        citizenId,
        opdesSessionId,
        opdukSessionId,
        opdesToken,
        opdukToken,
        citizenToken,
        parentServiceId,
        emptyParentServiceId,
        inactiveParentServiceId,
        childAId,
        childBId,
        inactiveChildId
    };
}

describe("GET /api/v1/village-operator/services", () => {
    let fixture: SeededFixture;

    beforeAll(async () => {
        fixture = await seedServiceTestFixture();
    });

    afterAll(async () => {
        await cleanupServiceTestData();
        await prisma.$disconnect();
    });

    it("should return 401 when Authorization header is missing", async () => {
        const res = await request(app).get("/api/v1/village-operator/services");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 for non-Operator Desa roles (Operator Dukcapil & Masyarakat)", async () => {
        const opdukRes = await request(app)
            .get("/api/v1/village-operator/services")
            .set("Authorization", `Bearer ${fixture.opdukToken}`);

        expect(opdukRes.status).toBe(403);
        expect(opdukRes.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });

        const citizenRes = await request(app)
            .get("/api/v1/village-operator/services")
            .set("Authorization", `Bearer ${fixture.citizenToken}`);

        expect(citizenRes.status).toBe(403);
        expect(citizenRes.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });

    it("should return 401 when operator session is expired or idle > 15 minutes", async () => {
        const past = new Date(Date.now() - 20 * 60 * 1000);
        await prisma.userSession.update({
            where: { id: fixture.opdesSessionId },
            data: { updatedAt: past }
        });

        const res = await request(app)
            .get("/api/v1/village-operator/services")
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(401);

        // Pulihkan sesi agar test berikutnya tetap berjalan
        await prisma.userSession.update({
            where: { id: fixture.opdesSessionId },
            data: { updatedAt: new Date() }
        });
    });

    it("should return active parent services by default with has_sub_services and paging", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/services")
            .query({ search: "Test" })
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Daftar layanan kependudukan berhasil dimuat");
        expect(Array.isArray(res.body.data)).toBe(true);

        const codes = res.body.data.map((item: { code: string }) => item.code);
        expect(codes).toContain(`${TEST_PREFIX}KK`);
        expect(codes).toContain(`${TEST_PREFIX}AK`);
        expect(codes).not.toContain(`${TEST_PREFIX}OFF`);
        expect(codes).not.toContain(`${TEST_PREFIX}AK_CHILD_1`);

        const akItem = res.body.data.find((item: { code: string }) => item.code === `${TEST_PREFIX}AK`);
        expect(akItem?.has_sub_services).toBe(true);

        const kkItem = res.body.data.find((item: { code: string }) => item.code === `${TEST_PREFIX}KK`);
        expect(kkItem?.has_sub_services).toBe(false);

        expect(res.body.paging).toMatchObject({
            current_page: 1,
            size: 8
        });
        expect(res.body.paging.total_data).toBeGreaterThanOrEqual(2);
    });

    it("should include active child services when parent_only=false", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/services")
            .query({ search: "Test", parent_only: "false", size: 50 })
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(200);
        const codes = res.body.data.map((item: { code: string }) => item.code);
        expect(codes).toContain(`${TEST_PREFIX}AK_CHILD_1`);
        expect(codes).not.toContain(`${TEST_PREFIX}AK_CHILD_OFF`);
        expect(codes).not.toContain(`${TEST_PREFIX}OFF`);
    });

    it("should support pagination (page & size) and case-insensitive search", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/services")
            .query({ search: "kelahiran test", page: 1, size: 1 })
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].code).toBe(`${TEST_PREFIX}AK`);
        expect(res.body.paging).toMatchObject({
            current_page: 1,
            size: 1,
            total_data: 1,
            total_page: 1
        });
    });

    it("should return 400 on invalid query parameters", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/services")
            .query({ page: 0, size: 999, parent_only: "maybe" })
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(400);
    });
});

describe("GET /api/v1/village-operator/services/:serviceId/sub-services", () => {
    let fixture: SeededFixtureSubService;

    beforeAll(async () => {
        fixture = await seedSubServiceTestFixture();
    });

    afterAll(async () => {
        await cleanupSubServiceTestData();
        await prisma.$disconnect();
    });

    it("should return 401 when Authorization header is missing", async () => {
        const res = await request(app).get(
            `/api/v1/village-operator/services/${fixture.parentServiceId}/sub-services`
        );

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 for non-Operator Desa roles", async () => {
        const opdukRes = await request(app)
            .get(`/api/v1/village-operator/services/${fixture.parentServiceId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.opdukToken}`);

        expect(opdukRes.status).toBe(403);
        expect(opdukRes.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });

        const citizenRes = await request(app)
            .get(`/api/v1/village-operator/services/${fixture.parentServiceId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.citizenToken}`);

        expect(citizenRes.status).toBe(403);
        expect(citizenRes.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });

    it("should return 400 when serviceId is not a valid UUID", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/services/not-a-uuid/sub-services")
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(400);
    });

    it("should return 404 when parent service does not exist", async () => {
        const missingId = randomUUID();
        const res = await request(app)
            .get(`/api/v1/village-operator/services/${missingId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(404);
        expect(res.body).toEqual({
            errors: "Layanan tidak ditemukan"
        });
    });

    it("should return 404 when parent service is inactive", async () => {
        const res = await request(app)
            .get(`/api/v1/village-operator/services/${fixture.inactiveParentServiceId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(404);
        expect(res.body).toEqual({
            errors: "Layanan tidak ditemukan"
        });
    });

    it("should return active sub-services ordered by code and exclude inactive children", async () => {
        const res = await request(app)
            .get(`/api/v1/village-operator/services/${fixture.parentServiceId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Daftar sub-layanan berhasil dimuat");
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(res.body.data).toHaveLength(2);

        expect(res.body.data[0]).toMatchObject({
            id: fixture.childAId,
            parent_id: fixture.parentServiceId,
            code: `${TEST_PREFIX_2}AK_A`,
            name: "Akta Kelahiran Anak Ayah dan Ibu Test"
        });
        expect(res.body.data[1]).toMatchObject({
            id: fixture.childBId,
            parent_id: fixture.parentServiceId,
            code: `${TEST_PREFIX_2}AK_B`,
            name: "Akta Kelahiran Anak Seorang Ibu Test"
        });

        const codes = res.body.data.map((item: { code: string }) => item.code);
        expect(codes).not.toContain(`${TEST_PREFIX_2}AK_OFF`);
    });

    it("should return 200 with empty array when parent service has no active sub-services", async () => {
        const res = await request(app)
            .get(`/api/v1/village-operator/services/${fixture.emptyParentServiceId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            message: "Daftar sub-layanan berhasil dimuat",
            data: []
        });
    });

    it("should return 401 when operator session is idle > 15 minutes", async () => {
        const past = new Date(Date.now() - 20 * 60 * 1000);
        await prisma.userSession.update({
            where: { id: fixture.opdesSessionId },
            data: { updatedAt: past }
        });

        const res = await request(app)
            .get(`/api/v1/village-operator/services/${fixture.parentServiceId}/sub-services`)
            .set("Authorization", `Bearer ${fixture.opdesToken}`);

        expect(res.status).toBe(401);

        await prisma.userSession.update({
            where: { id: fixture.opdesSessionId },
            data: { updatedAt: new Date() }
        });
    });
});