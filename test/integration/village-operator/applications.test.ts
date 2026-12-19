import { randomUUID } from "crypto";
import request from "supertest";
import { ApplicationStatus, UserRole } from "@prisma/client";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { generateAccessToken } from "../../../src/util/jwt";
import { encryptText } from "../../../src/util/crypto-helper";
import {
    cleanupAccountTestData,
    makeUniqueNik,
    seedAccountTestFixture,
    sha256
} from "../../helpers/account-test-helper";

describe("GET /api/v1/village-operator/applications/queue", () => {
    const queueTestPrefix = "TEST_QUEUE_OPDES";

    let opdesToken: string;
    let opdesUserId: string;
    let villageId: string;
    let serviceKkId: string;
    let serviceAktaId: string;

    async function cleanupQueueFixture(): Promise<void> {
        await prisma.application.deleteMany({
            where: {
                ticketNumber: {
                    startsWith: queueTestPrefix
                }
            }
        });
        await prisma.service.deleteMany({
            where: {
                code: {
                    startsWith: queueTestPrefix
                }
            }
        });
        await cleanupAccountTestData();
    }

    beforeAll(async () => {
        await cleanupQueueFixture();
    });

    beforeEach(async () => {
        const fixture = await seedAccountTestFixture();
        opdesUserId = fixture.opdesUser.id;
        villageId = fixture.village1.id;

        const serviceKk = await prisma.service.create({
            data: {
                id: randomUUID(),
                code: `${queueTestPrefix}_KK`,
                name: "Kartu Keluarga",
                isActive: true
            }
        });
        const serviceAkta = await prisma.service.create({
            data: {
                id: randomUUID(),
                code: `${queueTestPrefix}_AKTA`,
                name: "Akta Kelahiran",
                isActive: true
            }
        });

        serviceKkId = serviceKk.id;
        serviceAktaId = serviceAkta.id;

        const nik1 = makeUniqueNik("queue_1");
        const nik2 = makeUniqueNik("queue_2");
        const nikExcluded = makeUniqueNik("queue_excluded");

        await prisma.application.createMany({
            data: [
                {
                    id: randomUUID(),
                    ticketNumber: `${queueTestPrefix}-001`,
                    serviceId: serviceAktaId,
                    villageId,
                    submittedByOpdesId: opdesUserId,
                    applicantNikEncrypted: encryptText(nik1),
                    applicantNikHash: sha256(nik1),
                    applicantName: "Nerissa Ravencroft",
                    formData: {},
                    selfieFilePath: "/uploads/selfies/test-1.jpg",
                    status: ApplicationStatus.DIPROSES_DUKCAPIL,
                    createdAt: new Date("2026-10-10T08:00:00.000Z")
                },
                {
                    id: randomUUID(),
                    ticketNumber: `${queueTestPrefix}-002`,
                    serviceId: serviceKkId,
                    villageId,
                    submittedByOpdesId: opdesUserId,
                    applicantNikEncrypted: encryptText(nik2),
                    applicantNikHash: sha256(nik2),
                    applicantName: "Bagus Arya",
                    formData: {},
                    selfieFilePath: "/uploads/selfies/test-2.jpg",
                    status: ApplicationStatus.DIPROSES_DUKCAPIL_USULAN_PERBAIKAN,
                    createdAt: new Date("2026-10-10T09:00:00.000Z")
                },
                {
                    id: randomUUID(),
                    ticketNumber: `${queueTestPrefix}-003`,
                    serviceId: serviceKkId,
                    villageId,
                    submittedByOpdesId: opdesUserId,
                    applicantNikEncrypted: encryptText(nikExcluded),
                    applicantNikHash: sha256(nikExcluded),
                    applicantName: "Warga Selesai",
                    formData: {},
                    selfieFilePath: "/uploads/selfies/test-3.jpg",
                    status: ApplicationStatus.SELESAI,
                    createdAt: new Date("2026-10-11T08:00:00.000Z")
                }
            ]
        });

        const session = await prisma.userSession.create({
            data: {
                id: randomUUID(),
                userId: opdesUserId,
                deviceFingerprint: "test-device-fp-queue-001",
                deviceInfo: "Jest Supertest Agent",
                ipAddress: "127.0.0.1",
                refreshTokenHash: sha256(`refresh-${randomUUID()}`),
                isDeviceTrusted: true,
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                revokedAt: null
            }
        });

        opdesToken = generateAccessToken({
            userId: opdesUserId,
            role: UserRole.OPERATOR_DESA,
            sessionId: session.id
        });
    });

    afterEach(async () => {
        await cleanupQueueFixture();
    });

    afterAll(async () => {
        await cleanupQueueFixture();
        await prisma.$disconnect();
    });

    it("should return queue list with default pagination and mapped statuses", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/applications/queue")
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Daftar antrean permohonan berhasil dimuat");
        expect(res.body.data.total_queue).toBe(2);
        expect(res.body.data.items).toHaveLength(2);
        expect(res.body.data.items).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    applicant_name: "Nerissa Ravencroft",
                    service_name: "Akta Kelahiran",
                    submitted_date: "2026-10-10",
                    status: "Diproses Dukcapil"
                }),
                expect.objectContaining({
                    applicant_name: "Bagus Arya",
                    service_name: "Kartu Keluarga",
                    submitted_date: "2026-10-10",
                    status: "Diproses Dukcapil (Usulan Perbaikan)"
                })
            ])
        );
        expect(res.body.paging).toEqual({
            current_page: 1,
            total_page: 1,
            size: 15,
            total_data: 2
        });
    });

    it("should filter queue list by service_id, submission_date, search, page, and size", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/applications/queue")
            .query({
                service_id: serviceKkId,
                submission_date: "2026-10-10",
                search: "Bagus",
                page: "1",
                size: "10"
            })
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(200);
        expect(res.body.data.total_queue).toBe(1);
        expect(res.body.data.items).toHaveLength(1);
        expect(res.body.data.items[0]).toMatchObject({
            applicant_name: "Bagus Arya",
            service_name: "Kartu Keluarga",
            submitted_date: "2026-10-10",
            status: "Diproses Dukcapil (Usulan Perbaikan)"
        });
        expect(res.body.paging).toEqual({
            current_page: 1,
            total_page: 1,
            size: 10,
            total_data: 1
        });
    });

    it("should return 400 when service_id or submission_date query parameter is invalid", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/applications/queue")
            .query({
                service_id: "bukan-uuid",
                submission_date: "2026-02-30"
            })
            .set("Authorization", `Bearer ${opdesToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 401 when authorization header is missing", async () => {
        const res = await request(app)
            .get("/api/v1/village-operator/applications/queue")
            .set("Accept", "application/json");

        expect(res.status).toBe(401);
        expect(res.body).toHaveProperty("errors");
    });

    it("should return 403 when accessed by non-village-operator role", async () => {
        const citizenNik = makeUniqueNik("queue_forbidden_citizen");
        const citizen = await prisma.user.create({
            data: {
                id: randomUUID(),
                role: UserRole.MASYARAKAT,
                nikEncrypted: citizenNik,
                nikHash: sha256(citizenNik),
                username: "test_acc_opdes_queue_citizen",
                email: "test-acc-opdes-queue-citizen@example.com",
                phoneNumber: "081234599995",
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
            .get("/api/v1/village-operator/applications/queue")
            .set("Authorization", `Bearer ${citizenToken}`)
            .set("Accept", "application/json");

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            errors: "Akses ditolak. Halaman ini khusus untuk Operator Desa"
        });
    });
});