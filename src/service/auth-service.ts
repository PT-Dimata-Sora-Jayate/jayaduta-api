import crypto from "crypto";
import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma';
import { LoginInput } from "../validation/auth-validation";
import { RegisterInput } from '../validation/auth-validation';
import { AppError } from '../util/app-error';
import { decryptText, encryptText, hashNik } from '../util/crypto-helper';
import {generateAccessToken, generateOtpTempToken, generateRefreshToken} from "../util/jwt";
import {OtpPurpose, UserRole} from "@prisma/client";

const OTP_EXPIRES_IN_SECONDS = 300
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;
const REFRESH_TOKEN_DAYS = 7;
const RESET_TOKEN_EXPIRES_IN_SECONDS = 600;
const SALT_ROUNDS = 12;
const OPERATOR_IDLE_TIMEOUT_SECONDS = 900; // 15 menit tanpa aktivitas -> auto logout
const OPERATOR_REFRESH_TOKEN_HOURS = 12; // Maksimal 1 shift kerja (12 jam)
const ALLOWED_OPERATOR_ROLES: UserRole[] = [
    UserRole.OPERATOR_DESA,
    UserRole.OPERATOR_DUKCAPIL,
    UserRole.ADMIN_SISTEM
];

function hashValue(raw: string): string {
    return crypto.createHash("sha256").update(raw).digest("hex");
}

function formatRoleLabel(role: UserRole): string {
    return String(role).replace(/_/g, " ");
}

export interface VerifyOtpServiceInput {
    userId: string;
    purpose?: "LOGIN_OTP";
    deviceFingerprint: string;
    otpCode: number;
    deviceInfo: string | null;
    ipAddress: string | null;
}

export interface ResendOtpServiceInput {
    userId: string;
    purpose?: "LOGIN_OTP";
}

export interface ForgotPasswordServiceInput {
    email: string;
}

export interface VerifyResetOtpServiceInput {
    otpSessionId: string;
    otpCode: number;
}

export interface ResetPasswordServiceInput {
    resetToken: string;
    newPassword: string;
}

export interface OperatorLoginServiceInput {
    username: string;
    password: string;
    deviceFingerprint: string;
    deviceInfo: string | null;
    ipAddress: string | null;
}

function generateOtp6Digit(): string {
    return crypto.randomInt(0, 1000000).toString().padStart(6, "0");
}

function maskEmail(email: string): string {
    const [localPart, domain] = email.split("@");
    if (!localPart || !domain) return email;
    const visible = localPart.slice(0, Math.min(4, localPart.length));
    return `${visible}****@${domain}`;
}

function generateResetToken(): string {
    return `rst_${crypto.randomBytes(24).toString("hex")}`;
}

export class AuthService {
    public static async register(input: RegisterInput) {
        const nikHash = hashNik(input.nik);

        const existingUsers = await prisma.user.findMany({
            where: {
                OR: [
                    { nik_hash: nikHash },
                    { full_name: input.full_name },
                    { email: input.email },
                    { phone_number: input.phone_number },
                    { username: input.username }
                ],
            },
            select: {
                nik_hash: true,
                full_name: true,
                email: true,
                phone_number: true,
                username: true
            }
        });

        if (existingUsers.length > 0) {
            const errors: Record<string, string[]> = {};

            if (existingUsers.some((u) => u.nik_hash === nikHash))  errors.nik = ['NIK sudah terdaftar'];
            if (existingUsers.some((u) => u.full_name === input.full_name))  errors.full_name = ['Nama lengkap sudah terdaftar'];
            if (existingUsers.some((u) => u.email === input.email)) errors.email = ['Email sudah terdaftar'];
            if (existingUsers.some((u) => u.phone_number === input.phone_number)) errors.phone_number = ['Nomor HP/Whatsapp sudah terdaftar'];
            if (existingUsers.some((u) => u.username === input.username)) errors.username = ['Nama Pengguna sudah digunakan'];

            throw new AppError('Data sudah terdaftar', 409);
        }

        const passwordHash = await bcrypt.hash(input.password, 12);

        const created = await prisma.user.create({
            data: {
                role: 'MASYARAKAT',
                nikEncrypted: encryptText(input.nik),
                nikHash: nikHash,
                kkNumberEncrypted: encryptText(input.kk_number),
                fullName: input.full_name,
                phoneNumber: input.phone_number,
                email: input.email,
                username: input.username,
                passwordHash: passwordHash,
                isActive: true
            },
            select: {
                id: true,
                role: true,
                fullName: true,
                phoneNumber: true,
                email: true,
                username: true,
                isActive: true,
                createdAt: true
            },
        });

        return {
            id: Number(created.id),
            role: created.role,
            nik: input.nik,
            full_name: created.fullName,
            kk_number: input.kk_number,
            phone_number: created.phoneNumber,
            email: created.email,
            username: created.username,
            is_active: created.isActive,
            created_at: created.createdAt
        };
    }

    public static async login(input: LoginInput) {
        const isNik = /^\d{16}$/.test(input.identifier);
        const normalizedEmail = input.identifier.toLowerCase();
        const nikHash = isNik ? hashNik(input.identifier) : null;

        const user = await prisma.user.findFirst({
            where: {
                role: "MASYARAKAT",
                ...(isNik ? { nikHash } : { email: normalizedEmail })
            },
            select: {
                id: true,
                role: true,
                nikEncrypted: true,
                email: true,
                username: true,
                fullName: true,
                passwordHash: true,
                isActive: true
            }
        });

        if (!user) throw new AppError("NIK/Email atau kata sandi salah", 401);

        const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
        if (!isPasswordValid) throw new AppError("NIK/Email atau kata sandi salah", 401);

        if (!user.isActive) {
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        const now = new Date();

        const trustedSession = await prisma.userSession.findFirst({
            where: {
                userId: user.id,
                deviceFingerprint: input.deviceFingerprint,
                isDeviceTrusted: true,
                revokedAt: null,
                expiresAt: { gt: now }
            },
            select: { id: true }
        });

        if (!trustedSession) {
            const otpCode = generateOtp6Digit();
            const otpHash = hashValue(otpCode);
            const expiresAt = new Date(now.getTime() + OTP_EXPIRES_IN_SECONDS * 1000);

            await prisma.otpVerification.create({
                data: {
                    userId: user.id,
                    purpose: OtpPurpose.LOGIN_NEW_DEVICE,
                    channel: "EMAIL",
                    otpHash,
                    attemptCount: 0,
                    expiresAt
                }
            });

            // TODO: Kirim otpCode ke user.email via mail service

            const tempToken = generateOtpTempToken({
                userId: user.id,
                role: user.role
            });

            return {
                message: "Kode OTP telah dikirim melalui Email",
                data: {
                    requires_otp: true,
                    otp_channel: "EMAIL",
                    masked_email: maskEmail(user.email),
                    expires_in_seconds: OTP_EXPIRES_IN_SECONDS,
                    temp_token: tempToken
                }
            }
        }

        const refreshToken = generateRefreshToken({
            userId: user.id,
            role: user.role
        });
        const refreshTokenHash = hashValue(refreshToken);
        const sessionExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);

        await prisma.userSession.update({
            where: { id: trustedSession.id },
            data: {
                refreshTokenHash,
                deviceInfo: input.deviceInfo ?? null,
                ipAddress: input.ipAddress ?? null,
                expiresAt: sessionExpiresAt
            }
        });

        const accessToken = generateAccessToken({
            userId: user.id,
            role: user.role
        });

        const nikPlain = user.nikEncrypted ? decryptText(user.nikEncrypted) : null;

        return {
            message: "Login berhasil",
            data: {
                requires_otp: false,
                access_token: accessToken,
                refresh_token: refreshToken,
                user: {
                    id: user.id,
                    role: user.role,
                    nik: nikPlain,
                    full_name: user.fullName,
                    email: user.email,
                    username: user.username
                }
            }
        };
    }

    public static async verifyOtp(input: VerifyOtpServiceInput) {
        if (!input.userId || input.purpose !== "LOGIN_OTP") {
            throw new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401);
        }

        const now = new Date();

        const otpRecord = await prisma.otpVerification.findFirst({
            where: {
                userId: input.userId,
                purpose: OtpPurpose.LOGIN_NEW_DEVICE,
                verifiedAt: null
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        if (!otpRecord) {
            throw new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401);
        }

        if (otpRecord.expiresAt <= now) {
            throw new AppError("Kode OTP telah kedaluwarsa", 400);
        }

        if (otpRecord.attemptCount >= MAX_OTP_ATTEMPTS) {
            throw new AppError("Kode yang anda masukkan salah, pastikan kode sudah benar", 400);
        }

        const normalizedOtp = String(input.otpCode).padStart(6, "0");
        const submittedOtpHash = hashValue(normalizedOtp);

        if (submittedOtpHash !== otpRecord.otpHash) {
            await prisma.otpVerification.update({
                where: { id: otpRecord.id },
                data: {
                    attemptCount: { increment: 1 }
                }
            });
            throw new AppError("Kode yang anda masukkan salah, pastikan kode sudah benar", 400);
        }

        const user = await prisma.user.findUnique({
            where: { id: input.userId },
            select: {
                id: true,
                role: true,
                nikEncrypted: true,
                fullName: true,
                email: true,
                username: true,
                isActive: true
            }
        });

        if (!user) {
            throw new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401);
        }

        if (!user.isActive) {
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        await prisma.otpVerification.update({
            where: { id: otpRecord.id },
            data: {
                verifiedAt: now
            }
        });

        const refreshToken = generateRefreshToken({
            userId: user.id,
            role: user.role
        });
        const refreshTokenHash = hashValue(refreshToken);
        const sessionExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);

        const existingSession = await prisma.userSession.findFirst({
            where: {
                userId: user.id,
                deviceFingerprint: input.deviceFingerprint,
                revokedAt: null
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        if (existingSession) {
            await prisma.userSession.update({
                where: { id: existingSession.id },
                data: {
                    refreshTokenHash,
                    isDeviceTrusted: true,
                    deviceInfo: input.deviceInfo,
                    ipAddress: input.ipAddress,
                    expiresAt: sessionExpiresAt
                }
            });
        } else {
            await prisma.userSession.create({
                data: {
                    userId: user.id,
                    deviceFingerprint: input.deviceFingerprint,
                    deviceInfo: input.deviceInfo,
                    ipAddress: input.ipAddress,
                    refreshTokenHash,
                    isDeviceTrusted: true,
                    expiresAt: sessionExpiresAt
                }
            });
        }

        const accessToken = generateAccessToken({
            userId: user.id,
            role: user.role
        });

        const nikPlain = user.nikEncrypted ? decryptText(user.nikEncrypted) : null;

        return {
            access_token: accessToken,
            refresh_token: refreshToken,
            user: {
                id: user.id,
                role: user.role,
                nik: nikPlain,
                full_name: user.fullName,
                email: user.email,
                username: user.username
            }
        };
    }

    public static async resendOtp(input: ResendOtpServiceInput) {
        if (!input.userId || input.purpose !== "LOGIN_OTP") {
            throw new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401);
        }

        const user = await prisma.user.findUnique({
            where: { id: input.userId },
            select: {
                id: true,
                email: true,
                isActive: true
            }
        });

        if (!user) {
            throw new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401);
        }

        if (!user.isActive) {
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        const now = new Date();

        const latestOtp = await prisma.otpVerification.findFirst({
            where: {
                userId: user.id,
                purpose: OtpPurpose.LOGIN_NEW_DEVICE,
                verifiedAt: null
            },
            orderBy: {
                createdAt: "desc"
            },
            select: {
                id: true,
                createdAt: true
            }
        });

        if (latestOtp) {
            const elapsedSeconds = Math.floor((now.getTime() - latestOtp.createdAt.getTime()) / 1000);
            if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
                throw new AppError(
                    "Mohon tunggu 60 detik sebelum meminta kirim ulang kode OTP",
                    429
                );
            }
        }

        const otpCode = generateOtp6Digit();
        const otpHash = hashValue(otpCode);
        const expiresAt = new Date(now.getTime() + OTP_EXPIRES_IN_SECONDS * 1000);

        await prisma.otpVerification.create({
            data: {
                userId: user.id,
                purpose: OtpPurpose.LOGIN_NEW_DEVICE,
                channel: "EMAIL",
                otpHash,
                attemptCount: 0,
                expiresAt
            }
        });

        // TODO: Kirim otpCode ke user.email via mail service

        return {
            otp_channel: "EMAIL",
            masked_email: maskEmail(user.email),
            expires_in_seconds: OTP_EXPIRES_IN_SECONDS
        };
    }

    public static async forgotPassword(input: ForgotPasswordServiceInput) {
        const normalizedEmail = input.email.trim().toLowerCase();

        const user = await prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: {
                id: true,
                email: true,
                isActive: true
            }
        });

        if (!user) throw new AppError("Email tidak terdaftar dalam sistem", 404);

        if (!user.isActive) throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);

        const now = new Date();
        const otpCode = generateOtp6Digit();
        const otpHash = hashValue(otpCode);
        const expiresAt = new Date(now.getTime() + OTP_EXPIRES_IN_SECONDS * 1000);

        const otpRecord = await prisma.otpVerification.create({
            data: {
                userId: user.id,
                purpose: OtpPurpose.RESET_PASSWORD,
                channel: "EMAIL",
                otpHash,
                attemptCount: 0,
                expiresAt
            },
            select: {
                id: true
            }
        });

        // TODO: Kirim otpCode ke user.email via mail service untuk reset password

        return {
            otp_session_id: otpRecord.id,
            purpose: OtpPurpose.RESET_PASSWORD,
            channel: "EMAIL",
            email_masked: maskEmail(user.email),
            expires_in_seconds: OTP_EXPIRES_IN_SECONDS
        };
    }

    public static async verifyResetOtp(input: VerifyResetOtpServiceInput) {
        const now = new Date();

        const otpRecord = await prisma.otpVerification.findFirst({
            where: {
                id: input.otpSessionId,
                purpose: OtpPurpose.RESET_PASSWORD,
                verifiedAt: null
            }
        });

        if (!otpRecord) {
            throw new AppError("Kode yang anda masukkan salah, pastikan kode sudah benar", 400);
        }

        if (otpRecord.expiresAt <= now) {
            throw new AppError("Kode OTP telah kedaluwarsa", 400);
        }

        if (otpRecord.attemptCount >= MAX_OTP_ATTEMPTS) {
            throw new AppError("Kode yang anda masukkan salah, pastikan kode sudah benar", 400);
        }

        const normalizedOtp = String(input.otpCode).padStart(6, "0");
        const submittedOtpHash = hashValue(normalizedOtp);

        if (submittedOtpHash !== otpRecord.otpHash) {
            await prisma.otpVerification.update({
                where: { id: otpRecord.id },
                data: {
                    attemptCount: { increment: 1 }
                }
            });
            throw new AppError("Kode yang anda masukkan salah, pastikan kode sudah benar", 400);
        }

        const resetToken = generateResetToken();
        const resetTokenHash = hashValue(resetToken);
        const resetExpiresAt = new Date(now.getTime() + RESET_TOKEN_EXPIRES_IN_SECONDS * 1000);

        await prisma.otpVerification.update({
            where: { id: otpRecord.id },
            data: {
                verifiedAt: now,
                resetTokenHash,
                resetExpiresAt
            }
        });

        return {
            reset_token: resetToken,
            expires_in_seconds: RESET_TOKEN_EXPIRES_IN_SECONDS
        };
    }

    public static async resetPassword(input: ResetPasswordServiceInput): Promise<void> {
        if (!input.resetToken.startsWith("rst_")) {
            throw new AppError("Token reset kata sandi tidak valid atau sudah kedaluwarsa", 401);
        }

        const now = new Date();
        const resetTokenHash = hashValue(input.resetToken);

        const otpRecord = await prisma.otpVerification.findFirst({
            where: {
                purpose: OtpPurpose.RESET_PASSWORD,
                verifiedAt: { not: null },
                otpHash: resetTokenHash
            }
        });

        if (!otpRecord || otpRecord.expiresAt <= now) {
            throw new AppError("Token reset kata sandi tidak valid atau sudah kedaluwarsa", 401);
        }

        const user = await prisma.user.findUnique({
            where: { id: otpRecord.userId },
            select: {
                id: true,
                isActive: true
            }
        });

        if (!user) {
            throw new AppError("Token reset kata sandi tidak valid atau sudah kedaluwarsa", 401);
        }

        if (!user.isActive) {
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        const newPasswordHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);

        await prisma.$transaction([
            prisma.user.update({
                where: { id: user.id },
                data: {
                    passwordHash: newPasswordHash
                }
            }),
            prisma.otpVerification.update({
                where: { id: otpRecord.id },
                data: {
                    otpHash: "",
                    expiresAt: now
                }
            }),
            prisma.userSession.updateMany({
                where: {
                    userId: user.id,
                    revokedAt: null
                },
                data: {
                    revokedAt: now
                }
            })
        ]);
    }

    public static async operatorLogin(input: OperatorLoginServiceInput) {
        const normalizedUsername = input.username.trim();

        const user = await prisma.user.findUnique({
            where: { username: normalizedUsername },
            select: {
                id: true,
                role: true,
                username: true,
                fullName: true,
                email: true,
                passwordHash: true,
                isActive: true,
                workUnit: true,
                assignedVillages: {
                    select: {
                        village: {
                            select: {
                                id: true,
                                name: true
                            }
                        }
                    }
                }
            }
        });

        if (!user || !ALLOWED_OPERATOR_ROLES.includes(user.role)) {
            throw new AppError("Nama pengguna atau kata sandi salah", 401);
        }

        const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
        if (!isPasswordValid) {
            throw new AppError("Nama pengguna atau kata sandi salah", 401);
        }

        if (!user.isActive) {
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        const now = new Date();
        const sessionExpiresAt = new Date(now.getTime() + OPERATOR_REFRESH_TOKEN_HOURS * 60 * 60 * 1000);

        const refreshToken = generateRefreshToken({
            userId: user.id,
            role: user.role
        });
        const refreshTokenHash = hashValue(refreshToken);

        // Enforce 1 user = 1 device = 1 browser: cabut semua sesi aktif sebelumnya
        const newSession = await prisma.$transaction(async (tx) => {
            await tx.userSession.updateMany({
                where: {
                    userId: user.id,
                    revokedAt: null
                },
                data: {
                    revokedAt: now
                }
            });

            return tx.userSession.create({
                data: {
                    userId: user.id,
                    deviceFingerprint: input.deviceFingerprint,
                    deviceInfo: input.deviceInfo,
                    ipAddress: input.ipAddress,
                    refreshTokenHash,
                    isDeviceTrusted: true,
                    expiresAt: sessionExpiresAt
                },
                select: {
                    id: true
                }
            });
        });

        const accessToken = generateAccessToken({
            userId: user.id,
            role: user.role,
            sessionId: newSession.id
        });

        return {
            access_token: accessToken,
            refresh_token: refreshToken,
            idle_timeout_seconds: OPERATOR_IDLE_TIMEOUT_SECONDS,
            user: {
                id: user.id,
                role: formatRoleLabel(user.role),
                username: user.username,
                full_name: user.fullName,
                email: user.email,
                unit_kerja: user.workUnit ?? null,
                assigned_villages: user.assignedVillages.map((item) => ({
                    id: item.village.id,
                    name: item.village.name
                }))
            }
        };
    }
}