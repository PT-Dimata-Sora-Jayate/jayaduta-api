import { ZodError } from "zod";
import { logoutVillageOperatorSchema } from "../../../../src/validation/village-operator-validation";

describe("logoutVillageOperatorSchema", () => {
    const validRefreshToken =
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";

    it("should pass when body is omitted or empty object", () => {
        const omittedBodyResult = logoutVillageOperatorSchema.safeParse({
            query: {},
            params: {}
        });

        const emptyBodyResult = logoutVillageOperatorSchema.safeParse({
            body: {},
            query: {},
            params: {}
        });

        expect(omittedBodyResult.success).toBe(true);
        expect(emptyBodyResult.success).toBe(true);
    });

    it("should pass when refresh_token is omitted or undefined", () => {
        const result = logoutVillageOperatorSchema.safeParse({
            body: {
                refresh_token: undefined
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body?.refresh_token).toBeUndefined();
    });

    it("should pass and trim when refresh_token is a valid JWT format", () => {
        const result = logoutVillageOperatorSchema.safeParse({
            body: {
                refresh_token: `  ${validRefreshToken}  `
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body?.refresh_token).toBe(validRefreshToken);
        }
    });

    it("should fail when refresh_token is an empty or whitespace-only string", () => {
        const emptyResult = logoutVillageOperatorSchema.safeParse({
            body: {
                refresh_token: ""
            }
        });

        const whitespaceResult = logoutVillageOperatorSchema.safeParse({
            body: {
                refresh_token: "    "
            }
        });

        expect(emptyResult.success).toBe(false);
        if (!emptyResult.success) {
            expect(emptyResult.error).toBeInstanceOf(ZodError);
            expect(
                emptyResult.error.issues.some(
                    (i) =>
                        i.path.join(".") === "body.refresh_token" &&
                        i.message === "Format refresh token tidak valid"
                )
            ).toBe(true);
        }

        expect(whitespaceResult.success).toBe(false);
        if (!whitespaceResult.success) {
            expect(
                whitespaceResult.error.issues.some(
                    (i) =>
                        i.path.join(".") === "body.refresh_token" &&
                        i.message === "Format refresh token tidak valid"
                )
            ).toBe(true);
        }
    });

    it("should fail when refresh_token does not match JWT format", () => {
        const invalidTokens = [
            "not-a-jwt",
            "header.payload",
            "header.payload.sig.extra",
            "header!@#.payload.sig"
        ];

        for (const token of invalidTokens) {
            const result = logoutVillageOperatorSchema.safeParse({
                body: {
                    refresh_token: token
                }
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(
                    result.error.issues.some(
                        (i) =>
                            i.path.join(".") === "body.refresh_token" &&
                            i.message === "Format refresh token tidak valid"
                    )
                ).toBe(true);
            }
        }
    });

    it("should fail when refresh_token is not a string", () => {
        const nonStrings: unknown[] = [12345, true, {}, []];

        for (const value of nonStrings) {
            const result = logoutVillageOperatorSchema.safeParse({
                body: {
                    refresh_token: value
                }
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(
                    result.error.issues.some((i) => i.path.join(".") === "body.refresh_token")
                ).toBe(true);
            }
        }
    });

    it("should fail when body is not an object", () => {
        const result = logoutVillageOperatorSchema.safeParse({
            body: "invalid-body"
        });

        expect(result.success).toBe(false);
        if (!result.success) expect(result.error).toBeInstanceOf(ZodError);
    });
});