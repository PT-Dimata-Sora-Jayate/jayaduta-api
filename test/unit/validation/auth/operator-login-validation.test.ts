import { operatorLoginSchema } from "../../../../src/validation/auth-validation";

describe("Validasi Input Operator Login", () => {
    it("should pass and trim username when username and password are provided", () => {
        const result = operatorLoginSchema.safeParse({
            body: {
                username: "  lionelmessi  ",
                password: "iamgoat"
            }
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body).toEqual({
                username: "lionelmessi",
                password: "iamgoat"
            });
        }
    });

    it("should fail when username or password is empty", () => {
        const emptyUsernameResult = operatorLoginSchema.safeParse({
            body: {
                username: "   ",
                password: "iamgoat"
            }
        });

        expect(emptyUsernameResult.success).toBe(false);
        if (!emptyUsernameResult.success) {
            const messages = emptyUsernameResult.error.issues
                .filter((issue) => issue.path.join(".") === "body.username")
                .map((issue) => issue.message);
            expect(messages).toContain("Nama Pengguna wajib diisi");
        }

        const emptyPasswordResult = operatorLoginSchema.safeParse({
            body: {
                username: "lionelmessi",
                password: ""
            }
        });

        expect(emptyPasswordResult.success).toBe(false);
        if (!emptyPasswordResult.success) {
            const messages = emptyPasswordResult.error.issues
                .filter((issue) => issue.path.join(".") === "body.password")
                .map((issue) => issue.message);
            expect(messages).toContain("Kata sandi wajib diisi");
        }
    });
});