import { ZodError } from "zod";
import {getServiceListSchema, getSubServicesSchema} from "../../../../src/validation/village-operator-validation";

describe("getServiceListSchema", () => {
    describe("valid scenarios", () => {
        it("should apply default values when query is empty", async () => {
            const parsed = await getServiceListSchema.parseAsync({
                query: {}
            });

            expect(parsed.query).toEqual({
                parent_only: true,
                page: 1,
                size: 8
            });
        });

        it("should accept optional body and params as undefined", async () => {
            const parsed = await getServiceListSchema.parseAsync({
                body: undefined,
                query: { page: "2", size: "10" },
                params: undefined
            });

            expect(parsed.query).toEqual({
                parent_only: true,
                page: 2,
                size: 10
            });
        });

        it("should trim search string and keep valid search query", async () => {
            const parsed = await getServiceListSchema.parseAsync({
                query: {
                    search: "   Akta Kelahiran   "
                }
            });

            expect(parsed.query.search).toBe("Akta Kelahiran");
        });

        it.each([
            ["true", true],
            ["false", false],
            ["1", true],
            ["0", false],
            [" TRUE ", true],
            [" FALSE ", false],
            [true, true],
            [false, false]
        ])("should coerce parent_only=%p to %p", async (input, expected) => {
            const parsed = await getServiceListSchema.parseAsync({
                query: { parent_only: input }
            });

            expect(parsed.query.parent_only).toBe(expected);
        });

        it("should accept boundary values for page (1) and size (1 and 50)", async () => {
            const minParsed = await getServiceListSchema.parseAsync({
                query: { page: "1", size: "1" }
            });
            expect(minParsed.query.page).toBe(1);
            expect(minParsed.query.size).toBe(1);

            const maxParsed = await getServiceListSchema.parseAsync({
                query: { page: "100", size: "50" }
            });
            expect(maxParsed.query.page).toBe(100);
            expect(maxParsed.query.size).toBe(50);
        });

        it("should accept search at exact max length (100 chars)", async () => {
            const search100 = "a".repeat(100);
            const parsed = await getServiceListSchema.parseAsync({
                query: { search: search100 }
            });

            expect(parsed.query.search).toBe(search100);
        });
    });

    describe("invalid scenarios", () => {
        it("should reject when query object is missing", async () => {
            await expect(getServiceListSchema.parseAsync({})).rejects.toThrow(ZodError);
        });

        it.each(["yes", "no", "2", "-1", "", "null", "undefined"])(
            "should reject invalid parent_only string %p",
            async (invalidValue) => {
                await expect(
                    getServiceListSchema.parseAsync({
                        query: { parent_only: invalidValue }
                    })
                ).rejects.toThrow(ZodError);
            }
        );

        it.each([0, -1, "0", "-5", 1.5, "abc", NaN])(
            "should reject invalid page value %p",
            async (invalidPage) => {
                await expect(
                    getServiceListSchema.parseAsync({
                        query: { page: invalidPage }
                    })
                ).rejects.toThrow(ZodError);
            }
        );

        it.each([0, -1, 51, "0", "51", 2.5, "abc"])(
            "should reject invalid size value %p",
            async (invalidSize) => {
                await expect(
                    getServiceListSchema.parseAsync({
                        query: { size: invalidSize }
                    })
                ).rejects.toThrow(ZodError);
            }
        );

        it("should reject search exceeding max length (101 chars)", async () => {
            await expect(
                getServiceListSchema.parseAsync({
                    query: { search: "a".repeat(101) }
                })
            ).rejects.toThrow(ZodError);
        });

        it("should reject non-object body when provided", async () => {
            await expect(
                getServiceListSchema.parseAsync({
                    body: "invalid-body",
                    query: {}
                })
            ).rejects.toThrow(ZodError);
        });
    });
});

describe("getSubServicesSchema", () => {
    describe("valid scenarios", () => {
        it("should pass when params.serviceId is a valid UUID", async () => {
            const serviceId = "550e8400-e29b-41d4-a716-446655440000";

            const parsed = await getSubServicesSchema.parseAsync({
                params: { serviceId }
            });

            expect(parsed.params.serviceId).toBe(serviceId);
        });

        it("should pass when optional body and query are omitted or undefined", async () => {
            const serviceId = "11111111-2222-4333-8444-555555555555";

            const parsed = await getSubServicesSchema.parseAsync({
                body: undefined,
                query: undefined,
                params: { serviceId }
            });

            expect(parsed.params).toEqual({ serviceId });
        });

        it("should pass when body and query are empty objects", async () => {
            const serviceId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

            const parsed = await getSubServicesSchema.parseAsync({
                body: {},
                query: {},
                params: { serviceId }
            });

            expect(parsed.params.serviceId).toBe(serviceId);
        });
    });

    describe("invalid scenarios", () => {
        it.each([
            "",
            "   ",
            "123",
            "not-a-uuid",
            "550e8400e29b41d4a716446655440000",
            "550e8400-e29b-41d4-a716-44665544000g",
            "550e8400-e29b-41d4-a716"
        ])("should reject invalid params.serviceId %p", async (invalidId) => {
            await expect(
                getSubServicesSchema.parseAsync({
                    params: { serviceId: invalidId }
                })
            ).rejects.toThrow(ZodError);
        });

        it("should reject when params is missing", async () => {
            await expect(getSubServicesSchema.parseAsync({})).rejects.toThrow(ZodError);
        });

        it("should reject when serviceId key is missing from params", async () => {
            await expect(
                getSubServicesSchema.parseAsync({
                    params: {}
                })
            ).rejects.toThrow(ZodError);
        });

        it("should reject when body is not an object", async () => {
            await expect(
                getSubServicesSchema.parseAsync({
                    body: "invalid",
                    params: { serviceId: "550e8400-e29b-41d4-a716-446655440000" }
                })
            ).rejects.toThrow(ZodError);
        });

        it("should reject when query is not an object", async () => {
            await expect(
                getSubServicesSchema.parseAsync({
                    query: "invalid",
                    params: { serviceId: "550e8400-e29b-41d4-a716-446655440000" }
                })
            ).rejects.toThrow(ZodError);
        });
    });
});