import { registerSchema } from "../../../src/validation/auth-validation";
import { createValidRegisterPayload } from "../../helpers/payload-helper";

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