import { ZodError } from "zod";
import { getApplicationsQueueSchema } from "../../../../src/validation/village-operator-validation";

describe("getApplicationsQueueSchema", () => {
    const validServiceId = "66666666-6666-4666-8666-666666666661";

    it("should pass and apply default page and size when query is empty", () => {
        const result = getApplicationsQueueSchema.safeParse({
            query: {},
            params: {},
            body: {}
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.query).toEqual({
                page: 1,
                size: 15
            });
        }
    });

    it("should pass and trim valid search, service_id, submission_date, page, and size", () => {
        const result = getApplicationsQueueSchema.safeParse({
            query: {
                search: "  Nerissa  ",
                service_id: `  ${validServiceId}  `,
                submission_date: " 2026-10-10 ",
                page: "2",
                size: "25"
            }
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.query).toEqual({
                search: "Nerissa",
                service_id: validServiceId,
                submission_date: "2026-10-10",
                page: 2,
                size: 25
            });
        }
    });

    it("should allow empty or undefined service_id and submission_date", () => {
        const result = getApplicationsQueueSchema.safeParse({
            query: {
                service_id: "",
                submission_date: ""
            }
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.query.service_id).toBe("");
            expect(result.data.query.submission_date).toBe("");
        }
    });

    it("should fail when service_id is not a valid UUID", () => {
        const result = getApplicationsQueueSchema.safeParse({
            query: {
                service_id: "bukan-uuid"
            }
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBeInstanceOf(ZodError);
            expect(
                result.error.issues.some(
                    (i) =>
                        i.path.join(".") === "query.service_id" &&
                        i.message === "Format id layanan harus UUID"
                )
            ).toBe(true);
        }
    });

    it("should fail when submission_date has invalid format or non-existent calendar date", () => {
        const invalidDates = ["10-10-2026", "2026/10/10", "2026-02-30", "2026-13-01"];

        for (const dateValue of invalidDates) {
            const result = getApplicationsQueueSchema.safeParse({
                query: {
                    submission_date: dateValue
                }
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(
                    result.error.issues.some(
                        (i) =>
                            i.path.join(".") === "query.submission_date" &&
                            i.message === "Format tanggal pengajuan harus YYYY-MM-DD"
                    )
                ).toBe(true);
            }
        }
    });

    it("should fail when page or size is out of bounds or not an integer", () => {
        const invalidCases: Array<Record<string, unknown>> = [
            { page: "0" },
            { page: "-1" },
            { page: "1.5" },
            { size: "0" },
            { size: "101" },
            { size: "abc" }
        ];

        for (const query of invalidCases) {
            const result = getApplicationsQueueSchema.safeParse({ query });
            expect(result.success).toBe(false);
        }
    });
});