import { resetPasswordSchema } from "../../../../src/validation/auth-validation";

describe("Validasi Input Reset Password", () => {
    const validToken = "rst_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c";

    it("should pass and trim reset_token when new_password and confirm_password match", () => {
        const result = resetPasswordSchema.safeParse({
            body: {
                reset_token: `  ${validToken}  `,
                new_password: "passwordbaru123",
                confirm_password: "passwordbaru123"
            }
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body.reset_token).toBe(validToken);
            expect(result.data.body.new_password).toBe("passwordbaru123");
        }
    });

    it("should fail when new_password is empty/whitespace, too short, or confirm_password mismatches", () => {
        const emptyResult = resetPasswordSchema.safeParse({
            body: {
                reset_token: validToken,
                new_password: "   ",
                confirm_password: "   "
            }
        });

        expect(emptyResult.success).toBe(false);
        if (!emptyResult.success) {
            const messages = emptyResult.error.issues
                .filter((issue) => issue.path.join(".") === "body.new_password")
                .map((issue) => issue.message);
            expect(messages).toContain("Kata sandi baru wajib diisi");
        }

        const shortResult = resetPasswordSchema.safeParse({
            body: {
                reset_token: validToken,
                new_password: "1234567",
                confirm_password: "1234567"
            }
        });

        expect(shortResult.success).toBe(false);
        if (!shortResult.success) {
            const messages = shortResult.error.issues
                .filter((issue) => issue.path.join(".") === "body.new_password")
                .map((issue) => issue.message);
            expect(messages).toContain("Kata sandi baru harus terdiri minimal 8 karakter");
        }

        const mismatchResult = resetPasswordSchema.safeParse({
            body: {
                reset_token: validToken,
                new_password: "passwordbaru123",
                confirm_password: "passwordberbeda123"
            }
        });

        expect(mismatchResult.success).toBe(false);
        if (!mismatchResult.success) {
            const messages = mismatchResult.error.issues
                .filter((issue) => issue.path.join(".") === "body.confirm_password")
                .map((issue) => issue.message);
            expect(messages).toContain("Konfirmasi kata sandi tidak sesuai dengan kata sandi baru");
        }
    });
});