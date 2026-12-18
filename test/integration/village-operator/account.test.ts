import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import request from "supertest";
import { UserRole } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { AUDIT_CATEGORIES } from "../../../src/util/audit-categories";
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

describe("PUT /api/v1/village-operator/account", () => {
    const avatarsDir = path.resolve(process.cwd(), "uploads", "avatars");
    const createdAvatarPaths: string[] = [];

    let opdesToken: string;
    let opdesUserId: string;
    let opdesSessionId: string;
    let expectedNik: string;

    function cleanupUploadedTestAvatars(): void {
        while (createdAvatarPaths.length > 0) {
            const filePath = createdAvatarPaths.pop();
            if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
        }
    }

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
                deviceFingerprint: "test-device-fp-acc-put-001",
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
        cleanupUploadedTestAvatars();
        await cleanupAccountTestData();
    });

    afterAll(async () => {
        cleanupUploadedTestAvatars();
        await cleanupAccountTestData();
        await prisma.$disconnect();
    });

    it("should update email, phone_number, avatar file, and write audit log", async () => {
        const pngBuffer = Buffer.from(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082",
            "hex"
        );

        const res = await request(app)
            .put("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json")
            .field("email", "updated-opdes@example.com")
            .field("phone_number", "0819 8888 7777")
            .attach("avatar", pngBuffer, {
                filename: "avatar-test.png",
                contentType: "image/png"
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Profil akun berhasil diperbarui");
        expect(res.body.data).toEqual({
            id: opdesUserId,
            full_name: "I Made Gunawan",
            role: "Operator Desa",
            nik: expectedNik,
            email: "updated-opdes@example.com",
            phone_number: "0819 8888 7777",
            assigned_area: "Desa Test Delod Peken, Desa Test Kediri",
            avatar_url: expect.stringMatching(/^\/uploads\/avatars\/avatar-.*\.png$/)
        });

        const savedFileName = path.basename(res.body.data.avatar_url as string);
        createdAvatarPaths.push(path.join(avatarsDir, savedFileName));
        expect(fs.existsSync(createdAvatarPaths[0])).toBe(true);

        const auditLog = await prisma.auditLog.findFirst({
            where: {
                userId: opdesUserId,
                actionCategory: AUDIT_CATEGORIES.USER_MANAGEMENT,
                moduleName: "Ubah Profil Akun"
            },
            orderBy: { createdAt: "desc" }
        });
        expect(auditLog).not.toBeNull();
        expect(auditLog?.isSuccess).toBe(true);
    });

    it("should return 400 when validation fails for email, phone_number, or avatar format", async () => {
        const res = await request(app)
            .put("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json")
            .field("email", "bukan-email")
            .field("phone_number", "")
            .attach("avatar", Buffer.from("%PDF-1.4"), {
                filename: "invalid.pdf",
                contentType: "application/pdf"
            });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 409 when email is already owned by another user", async () => {
        const otherNik = makeUniqueNik("other_opdes_email");
        await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.OPERATOR_DESA,
                nikEncrypted: `enc:${otherNik}`,
                nikHash: sha256(`${ACCOUNT_TEST_PREFIX}_other`),
                username: "test_acc_opdes_other",
                email: "taken-opdes@example.com",
                phoneNumber: "081234500001",
                fullName: "Operator Lain",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            }
        });

        const res = await request(app)
            .put("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json")
            .field("email", "taken-opdes@example.com")
            .field("phone_number", "0812 3456 7890");

        expect(res.status).toBe(409);
        expect(res.body).toEqual({
            errors: "Email sudah digunakan oleh akun lain"
        });
    });

    it("should return 401 when authorization header is missing", async () => {
        const res = await request(app)
            .put("/api/v1/village-operator/account")
            .set("Accept", "application/json")
            .field("email", "updated-opdes@example.com")
            .field("phone_number", "0812 3456 7890");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 when accessed by non-village-operator role", async () => {
        const citizenNik = makeUniqueNik("put_forbidden_citizen");
        const citizen = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.MASYARAKAT,
                nikEncrypted: `enc:${citizenNik}`,
                nikHash: sha256(citizenNik),
                username: "test_acc_opdes_put_citizen",
                email: "test-acc-opdes-put-citizen@example.com",
                phoneNumber: "081234599992",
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
            .put("/api/v1/village-operator/account")
            .set("Authorization", `Bearer ${citizenToken}`)
            .set("Accept", "application/json")
            .field("email", "citizen-update@example.com")
            .field("phone_number", "0812 3456 7890");

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });
});

describe("PATCH /api/v1/village-operator/account/notifications-preferences", () => {
    let opdesToken: string;
    let opdesUserId: string;
    let opdesSessionId: string;
    let preferenceId: string;

    beforeAll(async () => {
        await cleanupAccountTestData();
    });

    beforeEach(async () => {
        const fixture = await seedAccountTestFixture();
        opdesUserId = fixture.opdesUser.id;
        preferenceId = fixture.preferences[0].id;

        const session = await prisma.userSession.create({
            data: {
                id: randomUUID(),
                userId: opdesUserId,
                deviceFingerprint: "test-device-fp-acc-patch-001",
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

    it("should upsert notification preference, return 200, and record audit log", async () => {
        const res = await request(app)
            .patch("/api/v1/village-operator/account/notifications-preferences")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                preferences: {
                    preference_id: preferenceId,
                    is_enabled: false
                }
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Preferensi notifikasi berhasil diperbarui");
        expect(res.body.data).toEqual({
            preference_id: preferenceId,
            code: `${ACCOUNT_TEST_PREFIX}_NEW_APP`,
            title: "Notifikasi pengajuan layanan baru",
            is_enabled: false
        });

        const savedPref = await prisma.userNotificationPreference.findUnique({
            where: {
                userId_preferenceId: {
                    userId: opdesUserId,
                    preferenceId
                }
            }
        });
        expect(savedPref?.isEnabled).toBe(false);

        const auditLog = await prisma.auditLog.findFirst({
            where: {
                userId: opdesUserId,
                actionCategory: AUDIT_CATEGORIES.USER_MANAGEMENT,
                moduleName: "Ubah Preferensi Notifikasi"
            },
            orderBy: { createdAt: "desc" }
        });
        expect(auditLog).not.toBeNull();
        expect(auditLog?.isSuccess).toBe(true);
    });

    it("should return 400 when preferences payload is invalid", async () => {
        const res = await request(app)
            .patch("/api/v1/village-operator/account/notifications-preferences")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                preferences: {
                    preference_id: "bukan-uuid",
                    is_enabled: "invalid"
                }
            });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 404 when preference_id does not exist", async () => {
        const res = await request(app)
            .patch("/api/v1/village-operator/account/notifications-preferences")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                preferences: {
                    preference_id: randomUUID(),
                    is_enabled: true
                }
            });

        expect(res.status).toBe(404);
        expect(res.body).toEqual({
            errors: "Preferensi notifikasi tidak ditemukan"
        });
    });

    it("should return 401 when authorization header is missing", async () => {
        const res = await request(app)
            .patch("/api/v1/village-operator/account/notifications-preferences")
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                preferences: {
                    preference_id: preferenceId,
                    is_enabled: true
                }
            });

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 when accessed by non-village-operator role", async () => {
        const citizenNik = makeUniqueNik("patch_forbidden_citizen");
        const citizen = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.MASYARAKAT,
                nikEncrypted: `enc:${citizenNik}`,
                nikHash: sha256(citizenNik),
                username: "test_acc_opdes_patch_citizen",
                email: "test-acc-opdes-patch-citizen@example.com",
                phoneNumber: "081234599993",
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
            .patch("/api/v1/village-operator/account/notifications-preferences")
            .set("Authorization", `Bearer ${citizenToken}`)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                preferences: {
                    preference_id: preferenceId,
                    is_enabled: true
                }
            });

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });
});