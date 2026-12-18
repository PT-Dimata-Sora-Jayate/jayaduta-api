import { ZodError } from "zod";
import { updateAccountProfileSchema } from "../../../../src/validation/village-operator-validation";
import { updateNotificationPreferencesSchema } from "../../../../src/validation/village-operator-validation";

describe("updateAccountProfileSchema", () => {
    it("should pass when email, phone_number, and optional avatar are valid", () => {
        const result = updateAccountProfileSchema.safeParse({
            body: {
                email: "  GunawanMade@Gmail.com ",
                phone_number: " 0812 3456 7890 ",
                avatar: {
                    fieldname: "avatar",
                    originalname: "profile.png",
                    mimetype: "image/png",
                    size: 102400,
                    path: "/tmp/profile.png",
                    filename: "profile.png"
                }
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body.email).toBe("GunawanMade@Gmail.com");
            expect(result.data.body.phone_number).toBe("0812 3456 7890");
        }
    });

    it("should pass when avatar is null or omitted", () => {
        const nullAvatarResult = updateAccountProfileSchema.safeParse({
            body: {
                email: "gunawanmade@gmail.com",
                phone_number: "0812 3456 7890",
                avatar: null
            }
        });

        const omittedAvatarResult = updateAccountProfileSchema.safeParse({
            body: {
                email: "gunawanmade@gmail.com",
                phone_number: "0812 3456 7890"
            }
        });

        expect(nullAvatarResult.success).toBe(true);
        expect(omittedAvatarResult.success).toBe(true);
    });

    it("should fail when email is missing", () => {
        const result = updateAccountProfileSchema.safeParse({
            body: {
                phone_number: "0812 3456 7890"
            }
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBeInstanceOf(ZodError);
            const emailIssues = result.error.issues.filter((i) => i.path.join(".") === "body.email");
            expect(emailIssues.some((i) => i.message === "Email wajib diisi")).toBe(true);
        }
    });

    it("should fail when email format is invalid or empty", () => {
        const emptyResult = updateAccountProfileSchema.safeParse({
            body: {
                email: "   ",
                phone_number: "0812 3456 7890"
            }
        });

        const invalidFormatResult = updateAccountProfileSchema.safeParse({
            body: {
                email: "bukan-email",
                phone_number: "0812 3456 7890"
            }
        });

        expect(emptyResult.success).toBe(false);
        if (!emptyResult.success) {
            expect(emptyResult.error.issues.some((i) => i.message === "Email wajib diisi")).toBe(true);
        }

        expect(invalidFormatResult.success).toBe(false);
        if (!invalidFormatResult.success) {
            expect(invalidFormatResult.error.issues.some((i) => i.message === "Format email tidak valid")).toBe(true);
        }
    });

    it("should fail when phone_number is missing or empty", () => {
        const missingResult = updateAccountProfileSchema.safeParse({
            body: {
                email: "gunawanmade@gmail.com"
            }
        });

        const emptyResult = updateAccountProfileSchema.safeParse({
            body: {
                email: "gunawanmade@gmail.com",
                phone_number: "   "
            }
        });

        expect(missingResult.success).toBe(false);
        if (!missingResult.success) {
            expect(missingResult.error.issues.some((i) => i.message === "Nomor telepon wajib diisi")).toBe(true);
        }

        expect(emptyResult.success).toBe(false);
        if (!emptyResult.success) {
            expect(emptyResult.error.issues.some((i) => i.message === "Nomor telepon wajib diisi")).toBe(true);
        }
    });

    it("should fail when avatar format is not JPG, JPEG, or PNG", () => {
        const result = updateAccountProfileSchema.safeParse({
            body: {
                email: "gunawanmade@gmail.com",
                phone_number: "0812 3456 7890",
                avatar: {
                    fieldname: "avatar",
                    originalname: "document.pdf",
                    mimetype: "application/pdf",
                    size: 51200
                }
            }
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(
                result.error.issues.some(
                    (i) => i.message === "Format foto profil harus berupa JPG, JPEG, atau PNG"
                )
            ).toBe(true);
        }
    });
});

describe("updateNotificationPreferencesSchema", () => {
    const validPreferenceId = "55555555-5555-4555-8555-555555555551";

    it("should pass when preferences object has valid UUID and boolean is_enabled", () => {
        const result = updateNotificationPreferencesSchema.safeParse({
            body: {
                preferences: {
                    preference_id: validPreferenceId,
                    is_enabled: true
                }
            },
            query: {},
            params: {}
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.body.preferences).toEqual({
                preference_id: validPreferenceId,
                is_enabled: true
            });
        }
    });

    it("should fail when preferences object is missing or not an object", () => {
        const missingResult = updateNotificationPreferencesSchema.safeParse({
            body: {}
        });

        const invalidTypeResult = updateNotificationPreferencesSchema.safeParse({
            body: {
                preferences: "invalid"
            }
        });

        expect(missingResult.success).toBe(false);
        if (!missingResult.success) {
            expect(missingResult.error).toBeInstanceOf(ZodError);
            expect(
                missingResult.error.issues.some(
                    (i) => i.message === "Nilai preferensi notifikasi tidak valid"
                )
            ).toBe(true);
        }

        expect(invalidTypeResult.success).toBe(false);
        if (!invalidTypeResult.success) {
            expect(
                invalidTypeResult.error.issues.some(
                    (i) => i.message === "Nilai preferensi notifikasi tidak valid"
                )
            ).toBe(true);
        }
    });

    it("should fail when preference_id is not a valid UUID", () => {
        const result = updateNotificationPreferencesSchema.safeParse({
            body: {
                preferences: {
                    preference_id: "bukan-uuid",
                    is_enabled: false
                }
            }
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(
                result.error.issues.some(
                    (i) =>
                        i.path.join(".") === "body.preferences.preference_id" &&
                        i.message === "Nilai preferensi notifikasi tidak valid"
                )
            ).toBe(true);
        }
    });

    it("should fail when is_enabled is not a boolean", () => {
        const result = updateNotificationPreferencesSchema.safeParse({
            body: {
                preferences: {
                    preference_id: validPreferenceId,
                    is_enabled: "true"
                }
            }
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(
                result.error.issues.some((i) => i.path.join(".") === "body.preferences.is_enabled")
            ).toBe(true);
        }
    });
});