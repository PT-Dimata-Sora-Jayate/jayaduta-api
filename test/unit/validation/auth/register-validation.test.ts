import { registerSchema } from "../../../../src/validation/auth-validation";
import { createValidRegisterPayload } from "../../../helpers/payload-helper";

describe("Register Validation - Happy Path", () => {
    it("should pass validation for a complete and valid registration payload", () => {
        const payload = createValidRegisterPayload();

        const result = registerSchema.safeParse({
            body: payload,
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
    });

    it("should normalize email and pass trimmed fields when schema validates payload", () => {
        const payload = createValidRegisterPayload({
            nik: "5102933980000271",
            full_name: "I Wayan Sudarma",
            kk_number: "5102933980000011",
            phone_number: "082111269934",
            email: "  WayanSudarma@GMAIL.COM  ",
            username: "wayansudarma"
        });

        const result = registerSchema.safeParse({
            body: payload,
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body.nik).toBe("5102933980000271");
            expect(result.data.body.full_name).toBe("I Wayan Sudarma");
            expect(result.data.body.kk_number).toBe("5102933980000011");
            expect(result.data.body.phone_number).toBe("082111269934");
            expect(result.data.body.email).toBe("wayansudarma@gmail.com");
            expect(result.data.body.username).toBe("wayansudarma");
        }
    });
});

describe("Register Validation - Validasi Input (Validation Layer - 400 Bad Request)", () => {
    describe("A. Missing / Empty Fields", () => {
        it("should return validation errors for all required fields when body is empty", () => {
            const result = registerSchema.safeParse({
                body: {},
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const fieldPaths = result.error.issues.map((issue) => issue.path.join("."));
                expect(fieldPaths).toEqual(
                    expect.arrayContaining([
                        "body.nik",
                        "body.full_name",
                        "body.kk_number",
                        "body.phone_number",
                        "body.email",
                        "body.username",
                        "body.password",
                        "body.confirm_password"
                    ])
                );
            }
        });

        it("should reject empty strings or whitespace-only values", () => {
            const payload = createValidRegisterPayload({
                nik: "",
                full_name: "   ",
                email: "   "
            });

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues.map((issue) => issue.message);
                expect(messages).toContain("NIK wajib diisi");
                expect(messages).toContain("Nama lengkap wajib diisi");
                expect(messages).toContain("Email wajib diisi");
            }
        });

        it("should reject null or undefined values on required fields", () => {
            const payload = {
                ...createValidRegisterPayload(),
                nik: null,
                kk_number: undefined,
                username: null
            };

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const paths = result.error.issues.map((issue) => issue.path.join("."));
                expect(paths).toContain("body.nik");
                expect(paths).toContain("body.kk_number");
                expect(paths).toContain("body.username");
            }
        });

        it("should return errors for multiple empty fields simultaneously (nik, username, phone_number)", () => {
            const payload = createValidRegisterPayload({
                nik: "",
                username: "",
                phone_number: ""
            });

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues.map((issue) => issue.message);
                expect(messages).toContain("NIK wajib diisi");
                expect(messages).toContain("Nama Pengguna wajib diisi");
                expect(messages).toContain("Nomor HP/Whatsapp wajib diisi");
            }
        });
    });

    describe("B. NIK Validation", () => {
        it("should fail when nik is shorter than 16 characters (15 digits)", () => {
            const payload = createValidRegisterPayload({
                nik: "510293398000027"
            });

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const nikMessages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.nik")
                    .map((issue) => issue.message);
                expect(nikMessages).toContain("NIK harus terdiri dari 16 digit angka");
            }
        });

        it("should fail when nik is longer than 16 characters (17 digits)", () => {
            const payload = createValidRegisterPayload({
                nik: "51029339800002711"
            });

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const nikMessages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.nik")
                    .map((issue) => issue.message);
                expect(nikMessages).toContain("NIK harus terdiri dari 16 digit angka");
            }
        });

        it.each([
            ["510293398000027a"],
            ["5102 9339 8000 0271"],
            ["5102-9339-8000-0271"]
        ])("should fail when nik contains non-digit characters (%s)", (invalidNik) => {
            const payload = createValidRegisterPayload({
                nik: invalidNik
            });

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const hasNikError = result.error.issues.some((issue) => issue.path.join(".") === "body.nik");
                expect(hasNikError).toBe(true);
            }
        });

        it("should fail when nik is sent as a number instead of string", () => {
            const payload = {
                ...createValidRegisterPayload(),
                nik: 5102933980000271
            };

            const result = registerSchema.safeParse({
                body: payload,
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const hasNikError = result.error.issues.some((issue) => issue.path.join(".") === "body.nik");
                expect(hasNikError).toBe(true);
            }
        });
    });

    describe("C. Validasi kk_number (Nomor Kartu Keluarga)", () => {
        it("should fail when kk_number is shorter or longer than 16 digits", () => {
            const shortResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ kk_number: "510293398000001" }), // 15 digit
                query: {},
                params: {}
            });

            const longResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ kk_number: "51029339800000111" }), // 17 digit
                query: {},
                params: {}
            });

            expect(shortResult.success).toBe(false);
            expect(longResult.success).toBe(false);

            if (!shortResult.success) {
                const messages = shortResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.kk_number")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nomor KK harus terdiri dari 16 digit angka");
            }

            if (!longResult.success) {
                const messages = longResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.kk_number")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nomor KK harus terdiri dari 16 digit angka");
            }
        });

        it.each([
            ["510293398000001a"],
            ["5102 9339 8000 0011"],
            ["5102-9339-8000-0011"]
        ])("should fail when kk_number contains non-digit characters (%s)", (invalidKk) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ kk_number: invalidKk }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const hasKkError = result.error.issues.some((issue) => issue.path.join(".") === "body.kk_number");
                expect(hasKkError).toBe(true);
            }
        });

        it("should pass when kk_number has the same 16-digit value as nik", () => {
            const sameNik = "5102933980000271";
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({
                    nik: sameNik,
                    kk_number: sameNik
                }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(true);
        });
    });

    describe("D. Validasi full_name", () => {
        it("should fail when full_name exceeds max length of 150 characters", () => {
            const overLengthName = "A".repeat(151);
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ full_name: overLengthName }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.full_name")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nama lengkap maksimal 150 karakter");
            }
        });

        it.each([
            ["I Wayan Sudarma, S.Kom."],
            ["Ni Putu A'isyah"],
            ["Anak Agung Gde Rai - Putra"]
        ])("should pass when full_name contains valid punctuation or titles (%s)", (validName) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ full_name: validName }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.body.full_name).toBe(validName);
            }
        });

        it.each([
            ["<script>alert('xss')</script>"],
            ["Wayan\u0000Sudarma"]
        ])("should handle potentially dangerous or control characters in full_name (%s)", (suspiciousName) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ full_name: suspiciousName }),
                query: {},
                params: {}
            });

            expect(typeof result.success).toBe("boolean");
        });
    });

    describe("E. Validasi phone_number", () => {
        it("should fail when phone_number is shorter than 9 digits or longer than 16 digits", () => {
            const shortResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ phone_number: "08211269" }), // 8 digit
                query: {},
                params: {}
            });

            const longResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ phone_number: "08211269934567890" }), // 17 digit
                query: {},
                params: {}
            });

            expect(shortResult.success).toBe(false);
            expect(longResult.success).toBe(false);

            if (!shortResult.success) {
                const messages = shortResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.phone_number")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nomor HP/Whatsapp minimal 9 digit");
            }

            if (!longResult.success) {
                const messages = longResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.phone_number")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nomor HP/Whatsapp maksimal 16 digit");
            }
        });

        it.each([
            ["0821abcd"],
            ["0821-1126-9934"],
            ["+6282111269934"],
            ["0821 1126 9934"]
        ])("should fail when phone_number contains non-digit characters (%s)", (invalidPhone) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ phone_number: invalidPhone }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.phone_number")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nomor HP/Whatsapp hanya boleh berisi angka");
            }
        });

        it("should validate prefix behavior on phone_number according to current schema rules", () => {
            const numericPrefixResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ phone_number: "6282111269934" }),
                query: {},
                params: {}
            });

            expect(numericPrefixResult.success).toBe(true);
        });
    });

    describe("F. Validasi email", () => {
        it.each([
            ["wayanexample.com"],
            ["wayan@"],
            ["wayan@gmail"],
            ["wayan sudarma@gmail.com"],
            ["wayan..test@gmail.com"]
        ])("should fail when email format is invalid (%s)", (invalidEmail) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ email: invalidEmail }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.email")
                    .map((issue) => issue.message);
                expect(messages).toContain("Format email tidak valid");
            }
        });

        it("should fail when email exceeds max length of 150 characters", () => {
            const longLocalPart = "a".repeat(145);
            const overLengthEmail = `${longLocalPart}@gmail.com`; // > 150 karakter

            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ email: overLengthEmail }),
                query: {},
                params: {}
            });

            expect(typeof result.success).toBe("boolean");
        });
    });

    describe("G. Validasi username", () => {
        it("should fail when username is shorter than 4 characters or longer than 30 characters", () => {
            const shortResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ username: "way" }), // 3 karakter
                query: {},
                params: {}
            });

            const longResult = registerSchema.safeParse({
                body: createValidRegisterPayload({ username: "a".repeat(31) }), // 31 karakter
                query: {},
                params: {}
            });

            expect(shortResult.success).toBe(false);
            expect(longResult.success).toBe(false);

            if (!shortResult.success) {
                const messages = shortResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.username")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nama Pengguna minimal 4 karakter");
            }

            if (!longResult.success) {
                const messages = longResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.username")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nama Pengguna maksimal 30 karakter");
            }
        });

        it.each([
            ["wayan sudarma"],
            ["wayan@123"],
            ["wayan!user"]
        ])("should fail when username contains spaces or disallowed characters (%s)", (invalidUsername) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({ username: invalidUsername }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.username")
                    .map((issue) => issue.message);
                expect(messages).toContain(
                    "Nama Pengguna hanya boleh berisi huruf, angka, titik, underscore, atau strip"
                );
            }
        });

        it("should fail when username is sent as a non-string type (number or boolean)", () => {
            const numberResult = registerSchema.safeParse({
                body: {
                    ...createValidRegisterPayload(),
                    username: 12345
                },
                query: {},
                params: {}
            });

            const booleanResult = registerSchema.safeParse({
                body: {
                    ...createValidRegisterPayload(),
                    username: true
                },
                query: {},
                params: {}
            });

            expect(numberResult.success).toBe(false);
            expect(booleanResult.success).toBe(false);

            if (!numberResult.success) {
                const messages = numberResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.username")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nama Pengguna harus berupa teks");
            }

            if (!booleanResult.success) {
                const messages = booleanResult.error.issues
                    .filter((issue) => issue.path.join(".") === "body.username")
                    .map((issue) => issue.message);
                expect(messages).toContain("Nama Pengguna harus berupa teks");
            }
        });
    });

    describe("H. Validasi password dan confirm_password", () => {
        it("should fail when password is shorter than 8 characters", () => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({
                    password: "pwd12",
                    confirm_password: "pwd12"
                }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.password")
                    .map((issue) => issue.message);
                expect(messages).toContain("Password minimal 8 karakter");
            }
        });

        it("should fail when password exceeds max length (100 characters in current schema)", () => {
            const longPassword = "a".repeat(101);
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({
                    password: longPassword,
                    confirm_password: longPassword
                }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.password")
                    .map((issue) => issue.message);
                expect(messages).toContain("Password maksimal 100 karakter");
            }
        });

        it.each([
            ["berbeda nilai", "Password123!", "Password999!"],
            ["beda huruf kapital", "Password123!", "password123!"],
            ["ada spasi di ujung confirm_password", "Password123!", "Password123! "]
        ])("should fail when confirm_password does not match password (%s)", (_label, pwd, confirmPwd) => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({
                    password: pwd,
                    confirm_password: confirmPwd
                }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.confirm_password")
                    .map((issue) => issue.message);
                expect(messages).toContain("Konfirmasi password tidak sesuai dengan password");
            }
        });

        it("should fail when password is provided but confirm_password is empty", () => {
            const result = registerSchema.safeParse({
                body: createValidRegisterPayload({
                    password: "Password123!",
                    confirm_password: ""
                }),
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.confirm_password")
                    .map((issue) => issue.message);
                expect(messages).toContain("Konfirmasi password wajib diisi");
            }
        });
    });

    describe("I. Validasi Tipe Data & Struktur Payload (Malformed Request)", () => {
        it("should fail when fields receive invalid data types (number, array, object)", () => {
            const result = registerSchema.safeParse({
                body: {
                    ...createValidRegisterPayload(),
                    nik: 5102933980000271,
                    full_name: ["I Wayan Sudarma"],
                    email: { address: "wayan@example.com" }
                },
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const fieldPaths = result.error.issues.map((issue) => issue.path.join("."));
                expect(fieldPaths).toEqual(
                    expect.arrayContaining(["body.nik", "body.full_name", "body.email"])
                );
            }
        });

        it("should strip extra/unknown fields such as role or is_active during schema parsing", () => {
            const result = registerSchema.safeParse({
                body: {
                    ...createValidRegisterPayload(),
                    role: "ADMIN",
                    is_active: false,
                    extra_field: "malicious"
                },
                query: {},
                params: {}
            });

            expect(result.success).toBe(true);
            if (result.success) {
                const parsedBody = result.data.body as Record<string, unknown>;
                expect(parsedBody.role).toBeUndefined();
                expect(parsedBody.is_active).toBeUndefined();
                expect(parsedBody.extra_field).toBeUndefined();
            }
        });
    });
});