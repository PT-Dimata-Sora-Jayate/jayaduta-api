import { forgotPasswordSchema } from "../../../../src/validation/auth-validation";

describe("Validasi Input Forgot Password", () => {
    it("should pass, trim, and lowercase valid email", () => {
        const result = forgotPasswordSchema.safeParse({
            body: { email: "  WAYANSUDARMA@GMAIL.COM  " }
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body.email).toBe("wayansudarma@gmail.com");
    });

    it("should fail when email is empty or invalid format", () => {
        for (const invalidEmail of ["", "   ", "wayansudarma", "wayansudarma@", "@gmail.com", 12345]) {
            const result = forgotPasswordSchema.safeParse({
                body: { email: invalidEmail }
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const messages = result.error.issues
                    .filter((issue) => issue.path.join(".") === "body.email")
                    .map((issue) => issue.message);
                expect(messages).toContain("Format email tidak valid");
            }
        }
    });
});