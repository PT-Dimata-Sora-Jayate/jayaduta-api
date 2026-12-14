import crypto from "crypto";
import bcrypt from "bcrypt";
import AuthService from "../../../../src/service/auth-service";
import { prisma } from "../../../../src/config/prisma";
import { encryptText, decryptText, hashNik } from "../../../../src/util/crypto-helper";
import { createValidRegisterPayload } from "../../../helpers/payload-helper";
import {AppError} from "../../../../src/util/app-error";
import { Prisma } from "@prisma/client";

jest.mock("../../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findFirst: jest.fn(),
            findUnique: jest.fn(),
            findMany: jest.fn(),
            create: jest.fn()
        }
    }
}));

function expectedNikHash(nik: string): string {
    return crypto.createHash("sha256").update(nik.trim()).digest("hex");
}

describe("Happy Path", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should register a citizen successfully and return expected data without sensitive fields", async () => {
        const payload = createValidRegisterPayload();
        const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
        (prisma.user.create as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
            role: "MASYARAKAT",
            fullName: payload.full_name,
            phoneNumber: payload.phone_number,
            email: payload.email,
            username: payload.username,
            isActive: true,
            createdAt: mockCreatedAt
        });

        const result = await AuthService.register({
            body: {
                nik: payload.nik,
                full_name: payload.full_name,
                kk_number: payload.kk_number,
                phone_number: payload.phone_number,
                email: payload.email,
                username: payload.username,
                password: payload.password,
                confirm_password: payload.confirm_password
            }
        });

        expect(result.role).toBe("MASYARAKAT");
        expect(result.full_name).toBe(payload.full_name);
        expect(result.nik).toBe(payload.nik);
        expect(result.kk_number).toBe(payload.kk_number);
        expect(result.phone_number).toBe(payload.phone_number);
        expect(result.email).toBe(payload.email);
        expect(result.username).toBe(payload.username);
        expect(result.is_active).toBe(true);
        expect(result.created_at).toBeDefined();

        const serialized = JSON.stringify(result);
        expect(serialized).not.toContain("passwordHash");
        expect(serialized).not.toContain("password_hash");
        expect(serialized).not.toContain("nikEncrypted");
        expect(serialized).not.toContain("nikHash");
    });
});

describe("Duplikasi & Konflik Data (Conflict Scenarios - 409 Conflict)", () => {
    describe("A. Konflik Tunggal (Single Field Conflict)", () => {
        beforeEach(() => {
            jest.clearAllMocks();
            process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        });

        it("should throw 409 Conflict when nik already exists (including with leading/trailing whitespace)", async () => {
            const payload = createValidRegisterPayload({
                nik: "  5102933980000271  "
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: expectedNikHash("5102933980000271"),
                    fullName: "Other Name",
                    email: "other@example.com",
                    phoneNumber: "089999999999",
                    username: "otheruser"
                }
            ]);

            await expect(AuthService.register({ body: payload })).rejects.toMatchObject<Partial<AppError>>({
                statusCode: 409
            });
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should throw 409 Conflict when email already exists (case-insensitive)", async () => {
            const payload = createValidRegisterPayload({
                email: "WAYANSUDARMA@GMAIL.COM"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "other-hash",
                    fullName: "Other Name",
                    email: "wayansudarma@gmail.com",
                    phoneNumber: "089999999999",
                    username: "otheruser"
                }
            ]);

            await expect(AuthService.register({ body: payload })).rejects.toMatchObject<Partial<AppError>>({
                statusCode: 409
            });
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should throw 409 Conflict when phone_number already exists", async () => {
            const payload = createValidRegisterPayload({
                phone_number: "082111269934"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "other-hash",
                    fullName: "Other Name",
                    email: "other@example.com",
                    phoneNumber: "082111269934",
                    username: "otheruser"
                }
            ]);

            await expect(AuthService.register({ body: payload })).rejects.toMatchObject<Partial<AppError>>({
                statusCode: 409
            });
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should throw 409 Conflict when username already exists", async () => {
            const payload = createValidRegisterPayload({
                username: "wayansudarma"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "other-hash",
                    fullName: "Other Name",
                    email: "other@example.com",
                    phoneNumber: "089999999999",
                    username: "wayansudarma"
                }
            ]);

            await expect(AuthService.register({ body: payload })).rejects.toMatchObject<Partial<AppError>>({
                statusCode: 409
            });
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("B. Konflik Ganda / Simultan (Multiple Fields Conflict)", () => {
        beforeEach(() => {
            jest.clearAllMocks();
            process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        });

        it("should throw 409 with all conflicting fields when multiple fields collide on a single existing user", async () => {
            const payload = createValidRegisterPayload({
                nik: "5102933980000271",
                email: "wayansudarma@gmail.com",
                phone_number: "082111269934",
                username: "wayansudarma"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: expectedNikHash(payload.nik),
                    fullName: payload.full_name,
                    email: payload.email,
                    phoneNumber: payload.phone_number,
                    username: payload.username
                }
            ]);

            try {
                await AuthService.register({ body: payload });
                fail("Expected AuthService.register to throw 409 AppError");
            } catch (error) {
                expect(error).toBeInstanceOf(AppError);
                const appErr = error as AppError & { errors?: Record<string, string[]> };
                expect(appErr.statusCode).toBe(409);
                expect(appErr.errors).toMatchObject({
                    nik: ["NIK sudah terdaftar"],
                    email: ["Email sudah terdaftar"],
                    phone_number: ["Nomor HP/Whatsapp sudah terdaftar"],
                    username: ["Nama Pengguna sudah digunakan"]
                });
            }

            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should aggregate conflicts across multiple existing users (2 or 3 conflicting fields)", async () => {
            const payload = createValidRegisterPayload({
                nik: "5102933980000271",
                email: "wayansudarma@gmail.com",
                phone_number: "082111269934",
                username: "unique_username"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: expectedNikHash(payload.nik),
                    fullName: "User One",
                    email: "user1@example.com",
                    phoneNumber: "081111111111",
                    username: "user1"
                },
                {
                    nikHash: "other-hash-2",
                    fullName: "User Two",
                    email: payload.email,
                    phoneNumber: payload.phone_number,
                    username: "user2"
                }
            ]);

            try {
                await AuthService.register({ body: payload });
                fail("Expected AuthService.register to throw 409 AppError");
            } catch (error) {
                expect(error).toBeInstanceOf(AppError);
                const appErr = error as AppError & { errors?: Record<string, string[]> };
                expect(appErr.statusCode).toBe(409);
                expect(appErr.errors).toMatchObject({
                    nik: ["NIK sudah terdaftar"],
                    email: ["Email sudah terdaftar"],
                    phone_number: ["Nomor HP/Whatsapp sudah terdaftar"]
                });
                expect(appErr.errors?.username).toBeUndefined();
            }

            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("C. Race Condition pada Registrasi Bersamaan", () => {
        beforeEach(() => {
            jest.clearAllMocks();
            process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        });

        it("should propagate Prisma P2002 unique constraint error when create fails concurrently after findMany check", async () => {
            const payload = createValidRegisterPayload();

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);

            const p2002Error = new Prisma.PrismaClientKnownRequestError(
                "Unique constraint failed on the fields: (`email`)",
                {
                    code: "P2002",
                    clientVersion: "test-version",
                    meta: { target: ["email"] }
                }
            );

            (prisma.user.create as jest.Mock).mockRejectedValue(p2002Error);

            await expect(AuthService.register({ body: payload })).rejects.toThrow(
                Prisma.PrismaClientKnownRequestError
            );
            await expect(AuthService.register({ body: payload })).rejects.toMatchObject({
                code: "P2002"
            });
        });

        it("should allow only one of two concurrent identical registrations to succeed if the other hits P2002", async () => {
            const payload = createValidRegisterPayload();
            const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);

            const p2002Error = new Prisma.PrismaClientKnownRequestError(
                "Unique constraint failed on the fields: (`nikHash`)",
                {
                    code: "P2002",
                    clientVersion: "test-version",
                    meta: { target: ["nikHash"] }
                }
            );

            let callCount = 0;
            (prisma.user.create as jest.Mock).mockImplementation(async () => {
                callCount += 1;
                if (callCount === 1) {
                    return {
                        id: "11111111-1111-1111-1111-111111111111",
                        role: "MASYARAKAT",
                        fullName: payload.full_name,
                        phoneNumber: payload.phone_number,
                        email: payload.email,
                        username: payload.username,
                        isActive: true,
                        createdAt: mockCreatedAt
                    };
                }
                throw p2002Error;
            });

            const [firstResult, secondResult] = await Promise.allSettled([
                AuthService.register({ body: payload }),
                AuthService.register({ body: payload })
            ]);

            const statuses = [firstResult.status, secondResult.status].sort();
            expect(statuses).toEqual(["fulfilled", "rejected"]);

            const rejected = [firstResult, secondResult].find(
                (r): r is PromiseRejectedResult => r.status === "rejected"
            );
            expect(rejected?.reason).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
            expect((rejected?.reason as Prisma.PrismaClientKnownRequestError).code).toBe("P2002");
        });
    });
});

describe("Keamanan, Kriptografi & Penyimpanan Data", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
    });

    describe("A. Enkripsi & Hashing NIK", () => {
        it("should encrypt NIK and KK with AES-256-GCM and decrypt back to original values", () => {
            const nik = "5102933980000271";
            const kk = "5102933980000011";

            const encryptedNik = encryptText(nik);
            const encryptedKk = encryptText(kk);

            expect(encryptedNik).not.toBe(nik);
            expect(encryptedNik.split(":")).toHaveLength(3);
            expect(decryptText(encryptedNik)).toBe(nik);

            expect(encryptedKk).not.toBe(kk);
            expect(encryptedKk.split(":")).toHaveLength(3);
            expect(decryptText(encryptedKk)).toBe(kk);
        });

        it("should generate deterministic 64-char hex SHA-256 hash for NIK and distinct IV/ciphertext across encryptions", () => {
            const nik = "5102933980000271";

            const hash1 = hashNik(nik);
            const hash2 = hashNik(`  ${nik}  `);
            const expectedHash = crypto.createHash("sha256").update(nik).digest("hex");

            expect(hash1).toBe(expectedHash);
            expect(hash2).toBe(expectedHash);
            expect(hash1).toMatch(/^[a-f0-9]{64}$/);

            const cipher1 = encryptText(nik);
            const cipher2 = encryptText(nik);
            expect(cipher1).not.toBe(cipher2);
            expect(decryptText(cipher1)).toBe(nik);
            expect(decryptText(cipher2)).toBe(nik);
        });

        it("should pass encrypted NIK/KK and deterministic nikHash to prisma.user.create in AuthService.register", async () => {
            const payload = createValidRegisterPayload();
            const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.user.create as jest.Mock).mockResolvedValue({
                id: "11111111-1111-1111-1111-111111111111",
                role: "MASYARAKAT",
                fullName: payload.full_name,
                phoneNumber: payload.phone_number,
                email: payload.email,
                username: payload.username,
                isActive: true,
                createdAt: mockCreatedAt
            });

            await AuthService.register({ body: payload });

            const createArg = (prisma.user.create as jest.Mock).mock.calls[0][0];
            expect(createArg.data.nikHash).toBe(hashNik(payload.nik));
            expect(createArg.data.nikEncrypted).not.toBe(payload.nik);
            expect(decryptText(createArg.data.nikEncrypted)).toBe(payload.nik);
            expect(createArg.data.kkNumberEncrypted).not.toBe(payload.kk_number);
            expect(decryptText(createArg.data.kkNumberEncrypted)).toBe(payload.kk_number);
        });
    });

    describe("B. Hashing Password", () => {
        it("should hash password with bcrypt and generate different hashes for identical passwords", async () => {
            const payload = createValidRegisterPayload({
                password: "password123",
                confirm_password: "password123"
            });
            const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.user.create as jest.Mock).mockResolvedValue({
                id: "11111111-1111-1111-1111-111111111111",
                role: "MASYARAKAT",
                fullName: payload.full_name,
                phoneNumber: payload.phone_number,
                email: payload.email,
                username: payload.username,
                isActive: true,
                createdAt: mockCreatedAt
            });

            await AuthService.register({ body: payload });
            const firstHash = (prisma.user.create as jest.Mock).mock.calls[0][0].data.passwordHash as string;

            await AuthService.register({
                body: createValidRegisterPayload({
                    nik: "5102933980000272",
                    kk_number: "5102933980000012",
                    phone_number: "082111269935",
                    email: "other@example.com",
                    username: "otheruser",
                    password: "password123",
                    confirm_password: "password123"
                })
            });
            const secondHash = (prisma.user.create as jest.Mock).mock.calls[1][0].data.passwordHash as string;

            expect(firstHash).not.toBe(payload.password);
            expect(secondHash).not.toBe(payload.password);
            expect(firstHash).not.toBe(secondHash);
            await expect(bcrypt.compare(payload.password, firstHash)).resolves.toBe(true);
            await expect(bcrypt.compare(payload.password, secondHash)).resolves.toBe(true);
        });
    });

    describe("C. Default Role & Status", () => {
        it("should force role to MASYARAKAT and isActive to true on user creation", async () => {
            const payload = createValidRegisterPayload();
            const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.user.create as jest.Mock).mockResolvedValue({
                id: "11111111-1111-1111-1111-111111111111",
                role: "MASYARAKAT",
                fullName: payload.full_name,
                phoneNumber: payload.phone_number,
                email: payload.email,
                username: payload.username,
                isActive: true,
                workUnit: null,
                villageId: null,
                accessPinHash: null,
                createdAt: mockCreatedAt
            });

            const result = await AuthService.register({ body: payload });

            expect(prisma.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        role: "MASYARAKAT",
                        isActive: true
                    })
                })
            );
            expect(result.role).toBe("MASYARAKAT");
            expect(result.is_active).toBe(true);
        });
    });
});

describe("Penanganan Error Infrastruktur (System / Unexpected Errors - 500 Internal Server Error)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
    });

    describe("A. Kegagalan Koneksi / Query Database", () => {
        it("should propagate unexpected error when prisma.user.findMany fails", async () => {
            const payload = createValidRegisterPayload();
            const dbError = new Error("Database connection lost during findMany");

            (prisma.user.findMany as jest.Mock).mockRejectedValue(dbError);

            await expect(AuthService.register({ body: payload })).rejects.toThrow(
                "Database connection lost during findMany"
            );
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should propagate unexpected error when prisma.user.create fails", async () => {
            const payload = createValidRegisterPayload();
            const dbError = new Error("Database connection lost during create");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.user.create as jest.Mock).mockRejectedValue(dbError);

            await expect(AuthService.register({ body: payload })).rejects.toThrow(
                "Database connection lost during create"
            );
        });
    });

    describe("B. Kegagalan Utilitas Enkripsi / Hashing", () => {
        it("should throw error when DATA_ENCRYPTION_KEY is missing", async () => {
            const originalKey = process.env.DATA_ENCRYPTION_KEY;
            delete process.env.DATA_ENCRYPTION_KEY;

            const payload = createValidRegisterPayload();
            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);

            await expect(AuthService.register({ body: payload })).rejects.toThrow(
                "DATA_ENCRYPTION_KEY belum diatur di environment variable"
            );
            expect(prisma.user.create).not.toHaveBeenCalled();

            process.env.DATA_ENCRYPTION_KEY = originalKey;
        });

        it("should propagate error when password hashing fails", async () => {
            const payload = createValidRegisterPayload();
            const hashSpy = jest
                .spyOn(bcrypt, "hash")
                .mockImplementationOnce((() => Promise.reject(new Error("bcrypt hash failure"))) as never);

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);

            await expect(AuthService.register({ body: payload })).rejects.toThrow("bcrypt hash failure");
            expect(prisma.user.create).not.toHaveBeenCalled();

            hashSpy.mockRestore();
        });
    });
});