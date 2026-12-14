import { verifyOtpSchema } from "../../../../src/validation/auth-validation";

describe("Validasi Input OTP", () => {
    it("should pass when otp_code is a valid 6-digit string", () => {
        const result = verifyOtpSchema.safeParse({
            body: { otp_code: "482910" },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body.otp_code).toBe("482910");
    });

    it("should trim whitespace around a 6-digit otp_code", () => {
        const result = verifyOtpSchema.safeParse({
            body: { otp_code: "  048291  " },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body.otp_code).toBe("048291");
    });

    it("should fail when otp_code is empty or not 6 digits", () => {
        for (const invalidOtp of ["", "12345", "1234567", "12a456", 482910]) {
            const result = verifyOtpSchema.safeParse({
                body: { otp_code: invalidOtp },
                query: {},
                params: {}
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.otp_code")
                    .map((issue) => issue.message);
                expect(messages).toContain("Kode OTP harus terdiri dari 6 digit angka");
            }
        }
    });
});