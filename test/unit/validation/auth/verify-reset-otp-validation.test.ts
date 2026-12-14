import { verifyResetOtpSchema } from "../../../../src/validation/auth-validation";

describe("Validasi Input Verify Reset Password OTP", () => {
    const validSessionId = "22222222-2222-4222-8222-222222222222";

    it("should pass and trim valid otp_session_id and 6-digit otp_code", () => {
        const result = verifyResetOtpSchema.safeParse({
            body: {
                otp_session_id: validSessionId,
                otp_code: "  482910  "
            }
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body).toEqual({
                otp_session_id: validSessionId,
                otp_code: "482910"
            });
        }
    });

    it("should fail with UUID error when otp_session_id is not a valid UUID", () => {
        for (const invalidSessionId of ["", "   ", "not-a-uuid", "12345"]) {
            const result = verifyResetOtpSchema.safeParse({
                body: {
                    otp_session_id: invalidSessionId,
                    otp_code: "482910"
                }
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.otp_session_id")
                    .map((issue) => issue.message);
                expect(messages).toContain("Format sesi OTP tidak valid");
            }
        }
    });

    it("should fail when otp_code is empty or not 6 digits", () => {
        for (const invalidOtp of ["", "123", "1234567", "abcdef", "12a456", 482910]) {
            const result = verifyResetOtpSchema.safeParse({
                body: {
                    otp_session_id: validSessionId,
                    otp_code: invalidOtp
                }
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.otp_code")
                    .map((issue) => issue.message);
                expect(messages.length).toBeGreaterThan(0);
            }
        }
    });
});