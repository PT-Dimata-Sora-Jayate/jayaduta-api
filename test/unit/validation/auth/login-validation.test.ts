import { loginSchema } from "../../../../src/validation/auth-validation";

describe("Field Wajib & Format Identifier", () => {
    it("should pass validation when identifier is a valid 16-digit NIK and x-device-fingerprint is present", () => {
        const result = loginSchema.safeParse({
            body: {
                identifier: "5102933980000271",
                password: "password123",
                deviceFingerprint: "device-fp-001"
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body.identifier).toBe("5102933980000271");
    });

    it("should pass validation and trim whitespace when identifier is a valid email", () => {
        const result = loginSchema.safeParse({
            body: {
                identifier: "  WayanSudarma@GMAIL.COM  ",
                password: "password123",
                deviceFingerprint: "device-fp-001"
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body.identifier).toBe("WayanSudarma@GMAIL.COM");
    });

    it("should fail when identifier is neither a 16-digit NIK nor a valid email", () => {
        const result = loginSchema.safeParse({
            body: {
                identifier: "510293398000027", // 15 digit
                password: "password123",
                deviceFingerprint: "device-fp-001"
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            const messages = result.error.issues
                .filter((issue) => issue.path.join(".") === "body.identifier")
                .map((issue) => issue.message);
            expect(messages).toContain(
                "NIK atau Email tidak valid (masukkan 16 digit NIK atau alamat Email yang benar)"
            );
        }
    });

    it("should fail when password or deviceFingerprint is missing/empty", () => {
        const result = loginSchema.safeParse({
            body: {
                identifier: "wayansudarma@gmail.com",
                password: "",
                deviceFingerprint: "   "
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            const paths = result.error.issues.map((issue) => issue.path.join("."));
            expect(paths).toContain("body.password");
            expect(paths).toContain("body.deviceFingerprint");
        }
    });
});