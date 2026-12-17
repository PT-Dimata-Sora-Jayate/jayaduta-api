import { randomUUID } from "crypto";
import request from "supertest";
import { UserRole } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { generateAccessToken } from "../../../src/util/jwt";
import {
    ACCOUNT_TEST_PREFIX,
    cleanupAccountTestData,
    makeUniqueNik,
    seedAccountTestFixture,
    sha256
} from "../../helpers/account-test-helper";

describe("GET /api/v1/village-operator/account", () => {
    let opdesToken: string;
    let opdesUserId: string;
    let opdesSessionId: string;
    let expectedNik: string;

    beforeAll(async () => {
        await cleanupAccountTestData();
    });

    beforeEach(async () => {
        const fixture = await seedAccountTestFixture();
        opdesUserId = fixture.opdesUser.id;
        expectedNik = fixture.rawNik;

        const session = await prisma.userSession.create({
            data: {
                id: randomUUID(),
                userId: opdesUserId,
                deviceFingerprint: "test-device-fp-acc-001",
                deviceInfo: "Jest Supertest Agent",
                ipAddress: "127.0.0.1",
                refreshTokenHash: sha256(`refresh-${randomUUID()}`),
                isDeviceTrusted: true,
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                revokedAt: null
            }
        });

        opdesSessionId = session.id;
        opdesToken = generateAccessToken({
            userId: opdesUserId,
            role: UserRole.OPERATOR_DESA,
            sessionId: opdesSessionId
        });
    });

    afterEach(async () => {
        await cleanupAccountTestData();
    });

    afterAll(async () => {
        await cleanupAccountTestData();
        await prisma.$disconnect();
    });

    it("should return profile, notification preferences, and activity logs for village operator", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Data pengaturan akun berhasil dimuat");
        expect(res.body.data.profile).toEqual({
            id: opdesUserId,
            full_name: "I Made Gunawan",
            role: "Operator Desa",
            nik: expectedNik,
            email: "test-acc-opdes-1@example.com",
            phone_number: "0812 3456 7890",
            assigned_area: "Desa Test Delod Peken, Desa Test Kediri",
            avatar_url: "https://example.com/avatars/10.jpg"
        });

        const testPrefs = res.body.data.notification_preferences.filter(
            (item: { code: string }) => item.code.startsWith(`${ACCOUNT_TEST_PREFIX}_`)
        );
        expect(testPrefs).toHaveLength(3);
        expect(testPrefs).toEqual([
            {
                preference_id: expect.any(String),
                code: `${ACCOUNT_TEST_PREFIX}_NEW_APP`,
                title: "Notifikasi pengajuan layanan baru",
                is_enabled: true
            },
            {
                preference_id: expect.any(String),
                code: `${ACCOUNT_TEST_PREFIX}_DOC_VAL`,
                title: "Notifikasi hasil validasi dokumen",
                is_enabled: true
            },
            {
                preference_id: expect.any(String),
                code: `${ACCOUNT_TEST_PREFIX}_SYS_UPD`,
                title: "Notifikasi pembaruan sistem",
                is_enabled: true
            }
        ]);

        expect(res.body.data.activity_logs).toHaveLength(2);
        expect(res.body.data.activity_logs[0]).toEqual({
            id: expect.any(String),
            logged_at: expect.any(String),
            activity: "Autentikasi & Sesi",
            description: "Berhasil Masuk Ke Sistem"
        });
    });

    it("should return 401 when authorization header is missing", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/account")
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 401 when operator session is revoked", async () => {
        await prisma.userSession.update({
            where: { id: opdesSessionId },
            data: { revokedAt: new Date() }
        });

        const res = await request(app)
            .get("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 when accessed by non-village-operator role", async () => {
        const nikCitizen = makeUniqueNik("forbidden_citizen");
        const citizen = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.MASYARAKAT,
                nikEncrypted: `enc:${nikCitizen}`,
                nikHash: sha256(nikCitizen),
                username: "test_acc_opdes_citizen",
                email: "test-acc-opdes-citizen@example.com",
                phoneNumber: "081234599991",
                fullName: "Warga Biasa",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            }
        });

        const citizenToken = generateAccessToken({
            userId: citizen.id,
            role: UserRole.MASYARAKAT
        });

        const res = await request(app)
            .get("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${citizenToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });
});