import { randomUUID } from "crypto";
import request from "supertest";
import { UserRole } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import {generateAccessToken} from "../../../src/util/jwt";
import {
    cleanupDashboardTestData,
    makeUniqueNik,
    seedDashboardTestFixture,
    sha256,
} from "../../helpers/dashboard-test-helper";

describe("GET /api/v1/village-operator/dashboard", () => {
    let opdesToken: string;
    let opdesUserId: string;
    let opdesSessionId: string;

    beforeAll(async () => {
        await cleanupDashboardTestData();
    });

    beforeEach(async () => {
        const fixture = await seedDashboardTestFixture();
        opdesUserId = fixture.opdesUser.id;

        const session = await prisma.userSession.create({
            data: {
                id: randomUUID(),
                userId: opdesUserId,
                deviceFingerprint: "test-device-fp-dash-001",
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
        await cleanupDashboardTestData();
    });

    afterAll(async () => {
        await cleanupDashboardTestData();
        await prisma.$disconnect();
    });

    it("200 OK - should return dashboard data for the village operator's scope/applications and active services only", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/dashboard")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            message: "Data dashboard operator desa berhasil dimuat",
            data: {
                summary: {
                    total_applications: 3,
                    new_applications_today: 1,
                    need_revision_count: 1,
                    completed_documents_count: 1,
                    ready_to_print_count: 1,
                },
                active_services_count: expect.any(Number),
                services: expect.any(Array)
            }
        });

        const testServicesInResponse = res.body.data.services.filter((s: { code: string }) =>
            s.code.startsWith("TEST_DASH_OPDES_")
        );
        expect(testServicesInResponse).toHaveLength(3);
        expect(testServicesInResponse.map((s: { code: string }) => s.code)).not.toContain(
            "TEST_DASH_OPDES_SRV_INACTIVE"
        );

        for (const srv of res.body.data.services) {
            expect(typeof srv.id).toBe("string");
            expect(srv.id).toMatch(
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
            );
        }
    });

    it("401 Unauthorized - should fail when Authorization header is missing", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/dashboard")
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("401 Unauthorized - should fail when bearer token is invalid or malformed", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/dashboard")
            .set("Authorization", "Bearer invalid.jwt.token")
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("401 Unauthorized - should fail when the operator session has been revoked (revokedAt != null)", async () => {
        await prisma.userSession.update({
            where: { id: opdesSessionId },
            data: { revokedAt: new Date() }
        });

        const res = await request(app)
            .get("/api/v1/village-operator/dashboard")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("403 Forbidden - should fail when accessed by MASYARAKAT role", async () => {
        const nikCitizen = makeUniqueNik("forbidden_citizen");
        const citizen = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.MASYARAKAT,
                nikEncrypted: `enc:${nikCitizen}`,
                nikHash: sha256(nikCitizen),
                username: "test_dash_opdes_citizen",
                email: "test-dash-opdes-citizen@example.com",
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
            .get("/api/v1/village-operator/dashboard")
            .set("Authorization", `Bearer ${citizenToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });

    it("403 Forbidden - should fail when accessed by OPERATOR_DUKCAPIL role", async () => {
        const nikOpduk = makeUniqueNik("forbidden_opduk");
        const opduk = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.OPERATOR_DUKCAPIL,
                nikEncrypted: `enc:${nikOpduk}`,
                nikHash: sha256(nikOpduk),
                username: "test_dash_opdes_opduk",
                email: "test-dash-opdes-opduk@example.com",
                phoneNumber: "081234599992",
                fullName: "Petugas Dukcapil",
                passwordHash: "$2b$10$testhashedpasswordvalue1234567890",
                isActive: true
            }
        });

        const session = await prisma.userSession.create({
            data: {
                id: randomUUID(),
                userId: opduk.id,
                deviceFingerprint: "test-device-fp-opduk",
                refreshTokenHash: sha256(`refresh-${randomUUID()}`),
                isDeviceTrusted: true,
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
            }
        });

        const opdukToken = generateAccessToken({
            userId: opduk.id,
            role: UserRole.OPERATOR_DUKCAPIL,
            sessionId: session.id
        });

        const res = await request(app)
            .get("/api/v1/village-operator/dashboard")
            .set("Authorization", `Bearer ${opdukToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa",
        });
    });

    it("403 Forbidden - should fail when the village operator account is inactive", async () => {
        await prisma.user.update({
            where: { id: opdesUserId },
            data: { isActive: false }
        });

        const res = await request(app)
            .get("/api/v1/village-operator/dashboard")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(403);
        expect(res.body).toHaveProperty("errors");
    });
});