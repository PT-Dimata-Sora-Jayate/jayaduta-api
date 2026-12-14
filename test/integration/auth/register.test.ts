import crypto from "crypto";
import request from "supertest";
import app from "../../../src/app";
import { prisma } from "../../../src/config/prisma";
import { createValidRegisterPayload } from "../../helpers/payload-helper";
import { Prisma } from "@prisma/client";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findFirst: jest.fn(),
            findMany: jest.fn(),
            create: jest.fn()
        }
    }
}));

//POST /api/v1/auth/register
describe("Happy Path", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should return 201 Created with citizen data when payload is valid", async () => {
        const payload = createValidRegisterPayload();
        const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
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

        const res = await request(app).post("/api/v1/auth/register").send(payload);

        expect(res.status).toBe(201);
        expect(res.body.message).toBe("Registrasi berhasil. Silahkan masuk menggunakan NIK atau Email anda");
        expect(res.body.data).toMatchObject({
            role: "MASYARAKAT",
            nik: payload.nik,
            full_name: payload.full_name,
            kk_number: payload.kk_number,
            phone_number: payload.phone_number,
            email: payload.email,
            username: payload.username,
            is_active: true
        });
        expect(res.body.data.created_at).toBeDefined();
        expect(res.body.data.password).toBeUndefined();
        expect(res.body.data.password_hash).toBeUndefined();
    });
});

describe("Validation Input (Validation Layer - 400 Bad Request)", () => {
    describe("A. Missing / Empty Fields", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request with field errors when body is empty", async () => {
            const res = await request(app).post("/api/v1/auth/register").send({});

            expect(res.status).toBe(400);
            expect(res.body.errors).toBeDefined();
            expect(Object.keys(res.body.errors)).toEqual(
                expect.arrayContaining([
                    "nik",
                    "full_name",
                    "kk_number",
                    "phone_number",
                    "email",
                    "username",
                    "password",
                    "confirm_password"
                ])
            );
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when fields are empty strings or whitespace", async () => {
            const payload = createValidRegisterPayload({
                nik: "",
                full_name: "   ",
                email: "   "
            });

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toContain("NIK wajib diisi");
            expect(res.body.errors.full_name).toContain("Nama lengkap wajib diisi");
            expect(res.body.errors.email).toContain("Email wajib diisi");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when fields are null or undefined", async () => {
            const payload = {
                ...createValidRegisterPayload(),
                nik: null,
                kk_number: undefined,
                username: null
            };

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toBeDefined();
            expect(res.body.errors.kk_number).toBeDefined();
            expect(res.body.errors.username).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request for multiple empty fields (nik, username, phone_number)", async () => {
            const payload = createValidRegisterPayload({
                nik: "",
                username: "",
                phone_number: ""
            });

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toEqual(
                expect.arrayContaining(["NIK wajib diisi", "NIK harus terdiri dari 16 digit angka"])
            );
            expect(res.body.errors.username).toContain("Nama Pengguna wajib diisi");
            expect(res.body.errors.phone_number).toContain("Nomor HP/Whatsapp wajib diisi");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("B. NIK Validation", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when nik is 15 digits", async () => {
            const payload = createValidRegisterPayload({
                nik: "510293398000027"
            });

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toContain("NIK harus terdiri dari 16 digit angka");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when nik is 17 digits", async () => {
            const payload = createValidRegisterPayload({
                nik: "51029339800002711"
            });

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toContain("NIK harus terdiri dari 16 digit angka");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it.each([
            ["510293398000027a"],
            ["5102 9339 8000 0271"],
            ["5102-9339-8000-0271"]
        ])("should return 400 Bad Request when nik has invalid characters (%s)", async (invalidNik) => {
            const payload = createValidRegisterPayload({
                nik: invalidNik
            });

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when nik is sent as a number", async () => {
            const payload = {
                ...createValidRegisterPayload(),
                nik: 5102933980000271
            };

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(400);
            expect(res.body.errors.nik).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("C. Validasi kk_number (Nomor Kartu Keluarga)", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when kk_number is not 16 digits", async () => {
            const res = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ kk_number: "510293398000001" }));

            expect(res.status).toBe(400);
            expect(res.body.errors.kk_number).toContain("Nomor KK harus terdiri dari 16 digit angka");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when kk_number contains non-digit characters", async () => {
            const res = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ kk_number: "5102-9339-8000-001a" }));

            expect(res.status).toBe(400);
            expect(res.body.errors.kk_number).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 201 Created when kk_number equals nik", async () => {
            const sameNik = "5102933980000271";
            const payload = createValidRegisterPayload({
                nik: sameNik,
                kk_number: sameNik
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

            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(payload);

            expect(res.status).toBe(201);
            expect(res.body.data.nik).toBe(sameNik);
            expect(res.body.data.kk_number).toBe(sameNik);
        });
    });

    describe("D. Validasi full_name", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when full_name exceeds 150 characters without touching DB", async () => {
            const res = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ full_name: "A".repeat(151) }));

            expect(res.status).toBe(400);
            expect(res.body.errors.full_name).toContain("Nama lengkap maksimal 150 karakter");
            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 201 Created for valid full_name with titles and apostrophe", async () => {
            const payload = createValidRegisterPayload({
                full_name: "I Wayan Sudarma, S.Kom."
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

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(201);
            expect(res.body.data.full_name).toBe("I Wayan Sudarma, S.Kom.");
        });
    });

    describe("E. Validasi phone_number", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when phone_number is too short or too long", async () => {
            const shortRes = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ phone_number: "08211269" }));

            const longRes = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ phone_number: "08211269934567890" }));

            expect(shortRes.status).toBe(400);
            expect(shortRes.body.errors.phone_number).toContain("Nomor HP/Whatsapp minimal 9 digit");

            expect(longRes.status).toBe(400);
            expect(longRes.body.errors.phone_number).toContain("Nomor HP/Whatsapp maksimal 16 digit");

            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when phone_number contains invalid characters without touching DB", async () => {
            const res = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ phone_number: "0821-1126-9934" }));

            expect(res.status).toBe(400);
            expect(res.body.errors.phone_number).toContain("Nomor HP/Whatsapp hanya boleh berisi angka");
            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("F. Validasi email", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it.each([
            ["wayan@"],
            ["wayan@gmail"],
            ["wayan..test@gmail.com"]
        ])("should return 400 Bad Request for invalid email (%s) without touching DB", async (invalidEmail) => {
            const res = await request(app).post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ email: invalidEmail }));

            expect(res.status).toBe(400);
            expect(res.body.errors.email).toContain("Format email tidak valid");
            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 201 Created and normalize email with whitespace and uppercase letters", async () => {
            const payload = createValidRegisterPayload({
                email: "  WayanSudarma@GMAIL.COM  "
            });
            const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.user.create as jest.Mock).mockResolvedValue({
                id: "11111111-1111-1111-1111-111111111111",
                role: "MASYARAKAT",
                fullName: payload.full_name,
                phoneNumber: payload.phone_number,
                email: "wayansudarma@gmail.com",
                username: payload.username,
                isActive: true,
                createdAt: mockCreatedAt
            });

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(201);
            expect(res.body.data.email).toBe("wayansudarma@gmail.com");
        });
    });

    describe("G. Validasi username", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when username length is out of range without touching DB", async () => {
            const shortRes = await request(app)
                .post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ username: "abc" }));

            const longRes = await request(app)
                .post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ username: "u".repeat(31) }));

            expect(shortRes.status).toBe(400);
            expect(shortRes.body.errors.username).toContain("Nama Pengguna minimal 4 karakter");

            expect(longRes.status).toBe(400);
            expect(longRes.body.errors.username).toContain("Nama Pengguna maksimal 30 karakter");

            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when username has spaces or invalid symbols", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(createValidRegisterPayload({ username: "wayan@123" }));

            expect(res.status).toBe(400);
            expect(res.body.errors.username).toContain(
                "Nama Pengguna hanya boleh berisi huruf, angka, titik, underscore, atau strip"
            );
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when username is not a string", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .send({
                    ...createValidRegisterPayload(),
                    username: 99999
                });

            expect(res.status).toBe(400);
            expect(res.body.errors.username).toContain("Nama Pengguna harus berupa teks");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("H. Validasi password dan confirm_password", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when password is too short", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(
                    createValidRegisterPayload({
                        password: "123",
                        confirm_password: "123"
                    })
                );

            expect(res.status).toBe(400);
            expect(res.body.errors.password).toContain("Password minimal 8 karakter");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when confirm_password does not match password", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(
                    createValidRegisterPayload({
                        password: "Password123!",
                        confirm_password: "DifferentPassword123!"
                    })
                );

            expect(res.status).toBe(400);
            expect(res.body.errors.confirm_password).toContain(
                "Konfirmasi password tidak sesuai dengan password"
            );
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request when password is filled but confirm_password is empty", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(
                    createValidRegisterPayload({
                        password: "Password123!",
                        confirm_password: ""
                    })
                );

            expect(res.status).toBe(400);
            expect(res.body.errors.confirm_password).toContain("Konfirmasi password wajib diisi");
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("I. Validasi Tipe Data & Struktur Payload (Malformed Request)", () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it("should return 400 Bad Request when field types are invalid without touching DB", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .send({
                    ...createValidRegisterPayload(),
                    nik: 5102933980000271,
                    full_name: ["I Wayan Sudarma"],
                    email: { invalid: true }
                });

            expect(res.status).toBe(400);
            expect(res.body.errors).toBeDefined();
            expect(res.body.errors.nik).toBeDefined();
            expect(res.body.errors.full_name).toBeDefined();
            expect(res.body.errors.email).toBeDefined();
            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 400 Bad Request on malformed JSON payload", async () => {
            const res = await request(app)
                .post("/api/v1/auth/register")
                .set("Content-Type", "application/json")
                .send("{ invalid json payload");

            expect(res.status).toBe(400);
            expect(res.body.errors).toBeDefined();
            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should not allow extra fields like role='ADMIN' to elevate user role upon registration", async () => {
            const payload = {
                ...createValidRegisterPayload(),
                role: "ADMIN",
                is_active: false
            };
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

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(201);
            expect(res.body.data.role).toBe("MASYARAKAT");
            expect(res.body.data.is_active).toBe(true);
            expect(prisma.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        role: "MASYARAKAT",
                        isActive: true
                    })
                })
            );
        });
    });
});

describe("Duplikasi & Konflik Data (Conflict Scenarios - 409 Conflict)", () => {
    describe("A. Konflik Tunggal (Single Field Conflict)", () => {
        beforeEach(() => {
            jest.clearAllMocks();
            process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        });

        it("should return 409 Conflict when nik already exists (including trailing whitespace)", async () => {
            const payload = createValidRegisterPayload({
                nik: "5102933980000271   "
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "matched-nik-hash",
                    fullName: "Existing User",
                    email: "existing@example.com",
                    phoneNumber: "081111111111",
                    username: "existinguser"
                }
            ]);

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 409 Conflict when email already exists (case-insensitive)", async () => {
            const payload = createValidRegisterPayload({
                email: "WAYANSUDARMA@GMAIL.COM"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "other-hash",
                    fullName: "Existing User",
                    email: "wayansudarma@gmail.com",
                    phoneNumber: "081111111111",
                    username: "existinguser"
                }
            ]);

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 409 Conflict when phone_number already exists", async () => {
            const payload = createValidRegisterPayload({
                phone_number: "082111269934"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "other-hash",
                    fullName: "Existing User",
                    email: "existing@example.com",
                    phoneNumber: "082111269934",
                    username: "existinguser"
                }
            ]);

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 409 Conflict when username already exists", async () => {
            const payload = createValidRegisterPayload({
                username: "wayansudarma"
            });

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: "other-hash",
                    fullName: "Existing User",
                    email: "existing@example.com",
                    phoneNumber: "081111111111",
                    username: "wayansudarma"
                }
            ]);

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toBeDefined();
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("B. Konflik Ganda / Simultan (Multiple Fields Conflict)", () => {
        beforeEach(() => {
            jest.clearAllMocks();
            process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        });

        it("should return 409 Conflict with errors for all 4 conflicting fields when a single user matches all", async () => {
            const payload = createValidRegisterPayload();
            const targetNikHash = crypto.createHash("sha256").update(payload.nik.trim()).digest("hex");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: targetNikHash,
                    fullName: payload.full_name,
                    email: payload.email,
                    phoneNumber: payload.phone_number,
                    username: payload.username
                }
            ]);

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toMatchObject({
                nik: ["NIK sudah terdaftar"],
                email: ["Email sudah terdaftar"],
                phone_number: ["Nomor HP/Whatsapp sudah terdaftar"],
                username: ["Nama Pengguna sudah digunakan"]
            });
            expect(prisma.user.create).not.toHaveBeenCalled();
        });

        it("should return 409 Conflict collecting simultaneous conflicts across multiple existing users", async () => {
            const payload = createValidRegisterPayload();
            const targetNikHash = crypto.createHash("sha256").update(payload.nik.trim()).digest("hex");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([
                {
                    nikHash: targetNikHash,
                    fullName: "Existing A",
                    email: "otherA@example.com",
                    phoneNumber: "081234567890",
                    username: "user_a"
                },
                {
                    nikHash: "different-hash",
                    fullName: "Existing B",
                    email: payload.email,
                    phoneNumber: "081234567891",
                    username: payload.username
                }
            ]);

            const res = await request(app).post("/api/v1/auth/register").send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toMatchObject({
                nik: ["NIK sudah terdaftar"],
                email: ["Email sudah terdaftar"],
                username: ["Nama Pengguna sudah digunakan"]
            });
            expect(prisma.user.create).not.toHaveBeenCalled();
        });
    });

    describe("C. Race Condition pada Registrasi Bersamaan", () => {
        beforeEach(() => {
            jest.clearAllMocks();
            process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
        });

        it("should return 409 Conflict instead of 500 when prisma.user.create throws P2002", async () => {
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

            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(payload);

            expect(res.status).toBe(409);
            expect(res.body.errors).toBeDefined();
        });

        it("should handle concurrent identical requests cleanly with one 201 and one 409", async () => {
            const payload = createValidRegisterPayload();
            const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);

            const p2002Error = new Prisma.PrismaClientKnownRequestError(
                "Unique constraint failed on the fields: (`username`)",
                {
                    code: "P2002",
                    clientVersion: "test-version",
                    meta: { target: ["username"] }
                }
            );

            (prisma.user.create as jest.Mock)
                .mockResolvedValueOnce({
                    id: "11111111-1111-1111-1111-111111111111",
                    role: "MASYARAKAT",
                    fullName: payload.full_name,
                    phoneNumber: payload.phone_number,
                    email: payload.email,
                    username: payload.username,
                    isActive: true,
                    createdAt: mockCreatedAt
                })
                .mockRejectedValueOnce(p2002Error);

            const [res1, res2] = await Promise.all([
                request(app).post("/api/v1/auth/register").send(payload),
                request(app).post("/api/v1/auth/register").send(payload)
            ]);

            const statuses = [res1.status, res2.status].sort();
            expect(statuses).toEqual([201, 409]);
        });
    });
});

describe("Penanganan Error Infrastruktur (System / Unexpected Errors - 500 Internal Server Error)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || "test-encryption-secret-key";
    });

    describe("A. Kegagalan Koneksi / Query Database", () => {
        it("should return 500 without leaking stack trace in production when prisma.user.findMany fails", async () => {
            const originalEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = "production";

            (prisma.user.findMany as jest.Mock).mockRejectedValue(
                new Error("SELECT * FROM users WHERE secret_sql_detail = 1")
            );

            const res = await request(app).post("/api/v1/auth/register").send(createValidRegisterPayload());

            expect(res.status).toBe(500);
            expect(res.body.errors).toBe("Terjadi kesalahan pada server");
            expect(JSON.stringify(res.body)).not.toContain("secret_sql_detail");
            expect(res.body.stack).toBeUndefined();

            process.env.NODE_ENV = originalEnv;
        });

        it("should return 500 when prisma.user.create throws an unexpected error", async () => {
            const originalEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = "production";

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.user.create as jest.Mock).mockRejectedValue(new Error("Unexpected DB write failure"));

            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(createValidRegisterPayload());

            expect(res.status).toBe(500);
            expect(res.body.errors).toBe("Terjadi kesalahan pada server");

            process.env.NODE_ENV = originalEnv;
        });
    });

    describe("B. Kegagalan Utilitas Enkripsi / Hashing", () => {
        it("should return 500 when DATA_ENCRYPTION_KEY is missing", async () => {
            const originalEnv = process.env.NODE_ENV;
            const originalKey = process.env.DATA_ENCRYPTION_KEY;

            process.env.NODE_ENV = "production";
            delete process.env.DATA_ENCRYPTION_KEY;

            (prisma.user.findMany as jest.Mock).mockResolvedValue([]);

            const res = await request(app)
                .post("/api/v1/auth/register")
                .send(createValidRegisterPayload());

            expect(res.status).toBe(500);
            expect(res.body.errors).toBe("Terjadi kesalahan pada server");

            process.env.NODE_ENV = originalEnv;
            process.env.DATA_ENCRYPTION_KEY = originalKey;
        });
    });
});

describe("Ringkasan Status HTTP Endpoint (201, 400, 409, 500)", () => {
    it("should cover 201, 400, 409, and 500 status responses through POST /api/v1/auth/register", async () => {
        const payload = createValidRegisterPayload();
        const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

        // 201 Created
        (prisma.user.findMany as jest.Mock).mockResolvedValueOnce([]);
        (prisma.user.create as jest.Mock).mockResolvedValueOnce({
            id: "11111111-1111-1111-1111-111111111111",
            role: "MASYARAKAT",
            fullName: payload.full_name,
            phoneNumber: payload.phone_number,
            email: payload.email,
            username: payload.username,
            isActive: true,
            createdAt: mockCreatedAt
        });
        const res201 = await request(app).post("/api/v1/auth/register").send(payload);
        expect(res201.status).toBe(201);

        // 400 Bad Request
        const res400 = await request(app).post("/api/v1/auth/register").send(createValidRegisterPayload({ nik: "123" }));
        expect(res400.status).toBe(400);

        // 409 Conflict
        (prisma.user.findMany as jest.Mock).mockResolvedValueOnce([
            {
                nikHash: "existing-hash",
                fullName: payload.full_name,
                email: payload.email,
                phoneNumber: payload.phone_number,
                username: payload.username
            }
        ]);
        const res409 = await request(app).post("/api/v1/auth/register").send(payload);
        expect(res409.status).toBe(409);

        // 500 Internal Server Error
        (prisma.user.findMany as jest.Mock).mockRejectedValueOnce(new Error("Boom"));
        const res500 = await request(app).post("/api/v1/auth/register").send(payload);
        expect(res500.status).toBe(500);
    });
});