import { randomUUID } from "crypto";
import request from "supertest";
import { UserRole } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { AUDIT_CATEGORIES } from "../../../src/util/audit-categories";
import { generateAccessToken } from "../../../src/util/jwt";
import {
    cleanupAccountTestData,
    makeUniqueNik,
    seedAccountTestFixture,
    sha256
} from "../../helpers/account-test-helper";

describe("POST /api/v1/village-operator/auth/logout", () => {
    const validRefreshToken =
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";

    let opdesToken: string;
    let opdesUserId: string;
    let opdesSessionId: string;

    beforeAll(async () => {
        await cleanupAccountTestData();
    });

    beforeEach(async () => {
        const fixture = await seedAccountTestFixture();
        opdesUserId = fixture.opdesUser.id;

        const session = await prisma.userSession.create({
            data: {
                id: randomUUID(),
                userId: opdesUserId,
                deviceFingerprint: "test-device-fp-logout-001",
                deviceInfo: "Jest Supertest Agent",
                ipAddress: "127.0.0.1",
                refreshTokenHash: sha256(validRefreshToken),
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

    it("should revoke active session without request body, return 200, and record audit log", async () => {
        const res = await request(app)
            .post("/api/v1/village-operator/auth/logout")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            message: "Berhasil keluar dari sistem",
            data: null
        });

        const updatedSession = await prisma.userSession.findUnique({
            where: { id: opdesSessionId }
        });
        expect(updatedSession?.revokedAt).not.toBeNull();

        const auditLog = await prisma.auditLog.findFirst({
            where: {
                userId: opdesUserId,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                moduleName: "Logout"
            },
            orderBy: { createdAt: "desc" }
        });
        expect(auditLog).not.toBeNull();
        expect(auditLog?.isSuccess).toBe(true);
    });

    it("should revoke active session when valid refresh_token is provided in body", async () => {
        const res = await request(app)
            .post("/api/v1/village-operator/auth/logout")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                refresh_token: validRefreshToken
            });

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            message: "Berhasil keluar dari sistem",
            data: null
        });

        const updatedSession = await prisma.userSession.findUnique({
            where: { id: opdesSessionId }
        });
        expect(updatedSession?.revokedAt).not.toBeNull();
    });

    it("should return 400 when refresh_token format is invalid", async () => {
        const res = await request(app)
            .post("/api/v1/village-operator/auth/logout")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send({
                refresh_token: "bukan-jwt-valid"
            });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 401 when authorization header is missing", async () => {
        const res = await request(app)
            .post("/api/v1/village-operator/auth/logout")
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 when accessed by non-village-operator role", async () => {
        const citizenNik = makeUniqueNik("logout_forbidden_citizen");
        const citizen = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.MASYARAKAT,
                nikEncrypted: `enc:${citizenNik}`,
                nikHash: sha256(citizenNik),
                username: "test_acc_opdes_logout_citizen",
                email: "test-acc-opdes-logout-citizen@example.com",
                phoneNumber: "081234599994",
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
            .post("/api/v1/village-operator/auth/logout")
            .set("Authorization", `Bearer ${citizenToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });
});