import { AuthService } from "../../../src/service/auth-service";
import { prisma } from "../../../src/config/prisma";
import { createValidRegisterPayload } from "../../helpers/payload-helper";

jest.mock("../../../src/config/prisma", () => ({
    prisma: {
        user: {
            findFirst: jest.fn(),
            findUnique: jest.fn(),
            findMany: jest.fn(),
            create: jest.fn()
        }
    }
}));

describe("AuthService.register - Happy Path", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should register a citizen successfully and return expected data without sensitive fields", async () => {
        const payload = createValidRegisterPayload();
        const mockCreatedAt = new Date("2026-12-01T11:01:18.000Z");

        (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
        (prisma.user.create as jest.Mock).mockResolvedValue({
            id: "11111111-1111-1111-1111-111111111111",
            role: "MASYARAKAT",
            fullName: payload.full_name,
            phoneNumber: payload.phone_number,
            email: payload.email,
            username: payload.username,
            isActive: true,
            createdAt: mockCreatedAt
        });

        const result = await AuthService.register({
            nik: payload.nik,
            fullName: payload.full_name,
            kkNumber: payload.kk_number,
            phoneNumber: payload.phone_number,
            email: payload.email,
            username: payload.username,
            password: payload.password
        });

        expect(result.role).toBe("MASYARAKAT");
        expect(result.full_name).toBe(payload.full_name);
        expect(result.nik).toBe(payload.nik);
        expect(result.kk_number).toBe(payload.kk_number);
        expect(result.phone_number).toBe(payload.phone_number);
        expect(result.email).toBe(payload.email);
        expect(result.username).toBe(payload.username);
        expect(result.is_active).toBe(true);
        expect(result.created_at).toBeDefined();

        const serialized = JSON.stringify(result);
        expect(serialized).not.toContain("passwordHash");
        expect(serialized).not.toContain("password_hash");
        expect(serialized).not.toContain("nikEncrypted");
        expect(serialized).not.toContain("nikHash");
    });
});