import crypto from "crypto";
import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma';
import { RegisterInput, LoginInput, VerifyOtpInput } from '../validation/auth-validation';
import { AppError } from '../util/app-error';
import { decryptText, encryptText, hashNik } from '../util/crypto-helper';
import {generateAccessToken, generateOtpTempToken, generateRefreshToken} from "../util/jwt";
import {OtpPurpose, UserRole, AuditRiskLevel} from "@prisma/client";
import {AuditLogService, maskIdentifier} from "./audit-log-service";
import { MailService } from "../util/mail-service";
import {AUDIT_CATEGORIES} from "../util/audit-categories";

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
    otpCode: string;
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
    otpCode: string;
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

class AuthService {
    public static async register(input: RegisterInput) {
        const {body} = input;
        const nikHash = hashNik(body.nik);

        const existingUsers = await prisma.user.findMany({
            where: {
                OR: [
                    { nikHash: nikHash },
                    { fullName: body.full_name },
                    { email: body.email },
                    { phoneNumber: body.phone_number },
                    { username: body.username }
                ],
            },
            select: {
                nikHash: true,
                fullName: true,
                email: true,
                phoneNumber: true,
                username: true
            }
        });

        if (existingUsers.length > 0) {
            const errors: Record<string, string[]> = {};

            if (existingUsers.some((u) => u.nikHash === nikHash))  errors.nik = ['NIK sudah terdaftar'];
            if (existingUsers.some((u) => u.fullName === body.full_name))  errors.full_name = ['Nama lengkap sudah terdaftar'];
            if (existingUsers.some((u) => u.email === body.email)) errors.email = ['Email sudah terdaftar'];
            if (existingUsers.some((u) => u.phoneNumber === body.phone_number)) errors.phone_number = ['Nomor HP/Whatsapp sudah terdaftar'];
            if (existingUsers.some((u) => u.username === body.username)) errors.username = ['Nama Pengguna sudah digunakan'];

            throw new AppError('Data sudah terdaftar', 409, errors);
        }

        const passwordHash = await bcrypt.hash(body.password, 12);

        const created = await prisma.user.create({
            data: {
                role: 'MASYARAKAT',
                nikEncrypted: encryptText(body.nik),
                nikHash: nikHash,
                kkNumberEncrypted: encryptText(body.kk_number),
                fullName: body.full_name,
                phoneNumber: body.phone_number,
                email: body.email,
                username: body.username,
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
            id: created.id,
            role: created.role,
            nik: body.nik,
            full_name: created.fullName,
            kk_number: body.kk_number,
            phone_number: created.phoneNumber,
            email: created.email,
            username: created.username,
            is_active: created.isActive,
            created_at: created.createdAt
        };
    }

    public static async login(input: LoginInput) {
        const { body } = input;

        const rawIdentifier = body.identifier.trim();
        const isNik = /^\d{16}$/.test(rawIdentifier);
        const normalizedEmail = rawIdentifier.toLowerCase();
        const safeIdentifierLabel = maskIdentifier(rawIdentifier);
        const baseMeta = {
            moduleName: "Login ke sistem",
            ipAddress: body.ipAddress ?? null,
            userAgent: body.deviceInfo ?? null
        };

        const user = await prisma.user.findFirst({
            where: {
                role: "MASYARAKAT",
                ...(isNik ? { nikHash: hashNik(rawIdentifier) } : { email: normalizedEmail })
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

        if (!user) {
            await AuditLogService.record({
                ...baseMeta,
                userId: null,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.NORMAL,
                isSuccess: false,
                description: "Percobaan login masyarakat gagal: akun dengan identitas " + safeIdentifierLabel + " tidak ditemukan"
            });
            throw new AppError("NIK/Email atau kata sandi salah", 401);
        }

        const now = new Date();

        const isPasswordValid = await bcrypt.compare(body.password, user.passwordHash);
        if (!isPasswordValid) {
            const { riskLevel, consecutiveCount } = await AuditLogService.resolvePasswordFailureRiskLevel(user.id, now);

            await AuditLogService.record({
                ...baseMeta,
                userId: user.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel,
                isSuccess: false,
                description: "Percobaan login masyarakat gagal " + consecutiveCount + "x berturut-turut: kata sandi salah untuk akun " + user.email
            });
            throw new AppError("NIK/Email atau kata sandi salah", 401);
        }

        if (!user.isActive) {
            await AuditLogService.record({
                ...baseMeta,
                userId: user.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: "Percobaan login masyarakat ditolak: akun " + user.email + " sedang dinonaktifkan"
            });
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        const latestDeviceSession = await prisma.userSession.findFirst({
            where: {
                userId: user.id,
                deviceFingerprint: body.deviceFingerprint
            },
            orderBy: {
                createdAt: "desc"
            },
            select: {
                id: true,
                isDeviceTrusted: true,
                revokedAt: true,
                expiresAt: true
            },
        });

        const hasActiveTrustedSession =
            Boolean(latestDeviceSession) &&
            latestDeviceSession!.isDeviceTrusted &&
            latestDeviceSession!.revokedAt === null &&
            latestDeviceSession!.expiresAt > now;

        if (!hasActiveTrustedSession) {
            const isSessionExpiredOrRevoked =
                Boolean(latestDeviceSession) &&
                Boolean(latestDeviceSession!.isDeviceTrusted) &&
                (latestDeviceSession!.revokedAt !== null || latestDeviceSession!.expiresAt <= now);
            const otpPurpose = isSessionExpiredOrRevoked
                ? OtpPurpose.SESSION_EXPIRED
                : OtpPurpose.LOGIN_NEW_DEVICE;

            const otpCode = generateOtp6Digit();
            const otpHash = hashValue(otpCode);
            const expiresAt = new Date(now.getTime() + OTP_EXPIRES_IN_SECONDS * 1000);

            await prisma.otpVerification.create({
                data: {
                    userId: user.id,
                    purpose: otpPurpose,
                    channel: "EMAIL",
                    otpHash,
                    attemptCount: 0,
                    expiresAt
                },
            });

            try {
                await MailService.sendOtpEmail({
                    to: user.email,
                    fullName: user.fullName,
                    otpCode,
                    expiresInSeconds: OTP_EXPIRES_IN_SECONDS,
                    purpose: otpPurpose,
                });
            } catch (error) {
                console.error("[AuthService.login] Gagal mengirim email OTP: ", error);
                await AuditLogService.record({
                    ...baseMeta,
                    userId: user.id,
                    actionCategory: AUDIT_CATEGORIES.AUTH,
                    riskLevel: AuditRiskLevel.NORMAL,
                    isSuccess: false,
                    description: "Gagal mengirim kode OTP email (" + otpPurpose + ") ke " + maskEmail(user.email)
                });
                throw new AppError("Gagal mengirim kode OTP melalui email, silakan coba lagi", 500);
            }

            await AuditLogService.record({
                ...baseMeta,
                userId: user.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.NORMAL,
                isSuccess: true,
                description: "Login masyarakat tervalidasi (" + otpPurpose + "), kode OTP dikirim ke email " + maskEmail(user.email)
            });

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
            };
        }

        const refreshToken = generateRefreshToken({
            userId: user.id,
            role: user.role
        });
        const refreshTokenHash = hashValue(refreshToken);
        const sessionExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);

        await prisma.userSession.update({
            where: { id: latestDeviceSession!.id },
            data: {
                refreshTokenHash,
                deviceInfo: body.deviceInfo ?? null,
                ipAddress: body.ipAddress ?? null,
                revokedAt: null,
                expiresAt: sessionExpiresAt
            }
        });

        const accessToken = generateAccessToken({
            userId: user.id,
            role: user.role
        });

        const nikPlain = decryptText(user.nikEncrypted);

        await AuditLogService.record({
            ...baseMeta,
            userId: user.id,
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.NORMAL,
            isSuccess: true,
            description: "Masyarakat " + user.fullName + " berhasil login dari perangkat terpercaya"
        });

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
        const baseMeta = {
            moduleName: "Verifikasi OTP Login",
            ipAddress: input.ipAddress ?? null,
            userAgent: input.deviceInfo ?? null
        };

        const otpRecord = await prisma.otpVerification.findFirst({
            where: {
                userId: input.userId,
                purpose: {
                    in: [OtpPurpose.LOGIN_NEW_DEVICE, OtpPurpose.SESSION_EXPIRED]
                },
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
            await AuditLogService.record({
                ...baseMeta,
                userId: input.userId,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.ANOMALI,
                isSuccess: false,
                description: `Percobaan verifikasi OTP ditolak: batas percobaan (${MAX_OTP_ATTEMPTS}x) telah terlampaui`
            });
            throw new AppError("Batas percobaan kode OTP telah terlampaui, silakan login ulang", 400);
        }

        const submittedOtpHash = hashValue(input.otpCode);

        if (submittedOtpHash !== otpRecord.otpHash) {
            const nextAttemptCount = otpRecord.attemptCount + 1;
            await prisma.otpVerification.update({
                where: { id: otpRecord.id },
                data: {
                    attemptCount: { increment: 1 }
                }
            });

            await AuditLogService.record({
                ...baseMeta,
                userId: input.userId,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel:
                    nextAttemptCount >= MAX_OTP_ATTEMPTS
                        ? AuditRiskLevel.ANOMALI
                        : AuditRiskLevel.NORMAL,
                isSuccess: false,
                description: `Verifikasi kode OTP gagal (percobaan ke-${nextAttemptCount}/${MAX_OTP_ATTEMPTS}): kode OTP tidak sesuai`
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
            await AuditLogService.record({
                ...baseMeta,
                userId: user.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: `Verifikasi OTP ditolak: akun ${user.email} sedang dinonaktifkan`
            });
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
                    revokedAt: null,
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

        await AuditLogService.record({
            ...baseMeta,
            userId: user.id,
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.NORMAL,
            isSuccess: true,
            description: `Verifikasi OTP berhasil dan perangkat ditandai terpercaya untuk akun ${user.email}`
        });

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
            await AuditLogService.record({
                userId: user.id,
                moduleName: "Kirim Ulang OTP Login",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: `Permintaan kirim ulang OTP ditolak: akun ${user.email} sedang dinonaktifkan`
            });
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

        const now = new Date();

        const latestOtp = await prisma.otpVerification.findFirst({
            where: {
                userId: user.id,
                purpose: {
                    in: [OtpPurpose.LOGIN_NEW_DEVICE, OtpPurpose.SESSION_EXPIRED]
                },
                verifiedAt: null
            },
            orderBy: {
                createdAt: "desc"
            },
            select: {
                id: true,
                purpose: true,
                createdAt: true
            }
        });

        if (latestOtp) {
            const elapsedSeconds = Math.floor((now.getTime() - latestOtp.createdAt.getTime()) / 1000);
            if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
                await AuditLogService.record({
                    userId: user.id,
                    moduleName: "Kirim Ulang OTP Login",
                    actionCategory: AUDIT_CATEGORIES.AUTH,
                    riskLevel: AuditRiskLevel.NORMAL,
                    isSuccess: false,
                    description: `Permintaan kirim ulang OTP terlalu cepat (cooldown ${RESEND_COOLDOWN_SECONDS} detik) untuk akun ${maskEmail(user.email)}`
                });
                throw new AppError(
                    "Mohon tunggu " + RESEND_COOLDOWN_SECONDS + " detik sebelum meminta kirim ulang kode OTP",
                    429
                );
            }
        }

        const otpPurpose = latestOtp?.purpose ?? OtpPurpose.LOGIN_NEW_DEVICE;
        const otpCode = generateOtp6Digit();
        const otpHash = hashValue(otpCode);
        const expiresAt = new Date(now.getTime() + OTP_EXPIRES_IN_SECONDS * 1000);

        await prisma.otpVerification.create({
            data: {
                userId: user.id,
                purpose: otpPurpose,
                channel: "EMAIL",
                otpHash,
                attemptCount: 0,
                expiresAt
            }
        });

        try {
            await MailService.sendOtpEmail({
                to: user.email,
                otpCode,
                expiresInSeconds: OTP_EXPIRES_IN_SECONDS,
                purpose: otpPurpose
            });
        } catch (error) {
            console.error("[AuthService.resendOtp] Gagal mengirim email OTP: ", error);
            await AuditLogService.record({
                userId: user.id,
                moduleName: "Kirim Ulang OTP Login",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.NORMAL,
                isSuccess: false,
                description: `Gagal mengirim ulang kode OTP email (${otpPurpose}) ke ${maskEmail(user.email)}`
            });
            throw new AppError("Gagal mengirim kode OTP melalui email, silakan coba lagi", 500);
        }

        await AuditLogService.record({
            userId: user.id,
            moduleName: "Kirim Ulang OTP Login",
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.NORMAL,
            isSuccess: true,
            description: `Kode OTP baru (${otpPurpose}) berhasil dikirim ulang ke email ${maskEmail(user.email)}`
        });

        return {
            otp_channel: "EMAIL",
            masked_email: maskEmail(user.email),
            expires_in_seconds: OTP_EXPIRES_IN_SECONDS
        };
    }

    public static async forgotPassword(input: ForgotPasswordServiceInput) {
        const normalizedEmail = input.email.trim().toLowerCase();
        const safeEmailLabel = maskIdentifier(normalizedEmail);

        const user = await prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: {
                id: true,
                email: true,
                isActive: true
            }
        });

        if (!user) {
            await AuditLogService.record({
                userId: null,
                moduleName: "Lupa Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.NORMAL,
                isSuccess: false,
                description: `Permintaan lupa kata sandi gagal: email ${safeEmailLabel} tidak terdaftar`
            });
            throw new AppError("Email tidak terdaftar dalam sistem", 404);
        }

        if (!user.isActive) {
            await AuditLogService.record({
                userId: user.id,
                moduleName: "Lupa Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: `Permintaan lupa kata sandi ditolak: akun ${maskEmail(user.email)} sedang dinonaktifkan`
            });
            throw new AppError("Akun Anda dinonaktifkan, silakan hubungi administrator", 403);
        }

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

        try {
            await MailService.sendOtpEmail({
                to: user.email,
                otpCode,
                expiresInSeconds: OTP_EXPIRES_IN_SECONDS,
                purpose: OtpPurpose.RESET_PASSWORD
            });
        } catch (error) {
            console.error("[AuthService.forgotPassword] Gagal mengirim email OTP: ", error);
            await AuditLogService.record({
                userId: user.id,
                moduleName: "Lupa Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.NORMAL,
                isSuccess: false,
                description: `Gagal mengirim kode OTP reset kata sandi ke email ${maskEmail(user.email)}`
            });
            throw new AppError("Gagal mengirim kode OTP melalui email, silakan coba lagi", 500);
        }

        await AuditLogService.record({
            userId: user.id,
            moduleName: "Lupa Kata Sandi",
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.SENSITIF,
            isSuccess: true,
            description: `Kode OTP reset kata sandi dikirim ke email ${maskEmail(user.email)}`
        });

        return {
            otp_session_id: otpRecord.id,
            purpose: "RESET PASSWORD",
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
            await AuditLogService.record({
                userId: otpRecord.userId,
                moduleName: "Verifikasi OTP Reset Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.ANOMALI,
                isSuccess: false,
                description: `Percobaan verifikasi OTP reset kata sandi ditolak: batas percobaan (${MAX_OTP_ATTEMPTS}x) telah terlampaui`
            });
            throw new AppError("Kode yang anda masukkan salah, pastikan kode sudah benar", 400);
        }

        const submittedOtpHash = hashValue(input.otpCode.trim());

        if (submittedOtpHash !== otpRecord.otpHash) {
            const nextAttemptCount = otpRecord.attemptCount + 1;
            await prisma.otpVerification.update({
                where: { id: otpRecord.id },
                data: {
                    attemptCount: { increment: 1 }
                }
            });

            await AuditLogService.record({
                userId: otpRecord.userId,
                moduleName: "Verifikasi OTP Reset Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel:
                    nextAttemptCount >= MAX_OTP_ATTEMPTS
                        ? AuditRiskLevel.ANOMALI
                        : AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: `Verifikasi OTP reset kata sandi gagal (percobaan ke-${nextAttemptCount}/${MAX_OTP_ATTEMPTS}): kode OTP tidak sesuai`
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
                otpHash: resetTokenHash,
                expiresAt: resetExpiresAt
            }
        });

        await AuditLogService.record({
            userId: otpRecord.userId,
            moduleName: "Verifikasi OTP Reset Kata Sandi",
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.SENSITIF,
            isSuccess: true,
            description: `Verifikasi OTP reset kata sandi berhasil dan token reset diterbitkan`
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

        if (!otpRecord || !otpRecord.expiresAt || otpRecord.expiresAt <= now) {
            await AuditLogService.record({
                userId: otpRecord?.userId ?? null,
                moduleName: "Reset Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: "Percobaan reset kata sandi gagal: token reset tidak valid atau sudah kedaluwarsa"
            });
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
            await AuditLogService.record({
                userId: otpRecord.userId,
                moduleName: "Reset Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: "Percobaan reset kata sandi gagal: pengguna tidak ditemukan"
            });
            throw new AppError("Token reset kata sandi tidak valid atau sudah kedaluwarsa", 401);
        }

        if (!user.isActive) {
            await AuditLogService.record({
                userId: user.id,
                moduleName: "Reset Kata Sandi",
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: "Reset kata sandi ditolak: akun sedang dinonaktifkan"
            });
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

        await AuditLogService.record({
            userId: user.id,
            moduleName: "Reset Kata Sandi",
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.SENSITIF,
            isSuccess: true,
            description: "Kata sandi berhasil diperbarui melalui reset token dan seluruh sesi aktif dicabut"
        });
    }

    public static async operatorLogin(input: OperatorLoginServiceInput) {
        const normalizedUsername = input.username.trim().toLowerCase();
        const safeUsernameLabel = maskIdentifier(normalizedUsername);
        const baseMeta = {
            moduleName: "Login Operator",
            ipAddress: input.ipAddress ?? null,
            userAgent: input.deviceInfo ?? null
        };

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
            await AuditLogService.record({
                ...baseMeta,
                userId: user?.id ?? null,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: user ? AuditRiskLevel.SENSITIF : AuditRiskLevel.NORMAL,
                isSuccess: false,
                description: user
                    ? `Percobaan login operator ditolak: role ${user.role} tidak diizinkan untuk ${safeUsernameLabel}`
                    : `Percobaan login operator gagal: username ${safeUsernameLabel} tidak ditemukan`
            });
            throw new AppError("Nama pengguna atau kata sandi salah", 401);
        }

        const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
        if (!isPasswordValid) {
            await AuditLogService.record({
                ...baseMeta,
                userId: user.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: `Percobaan login operator gagal: kata sandi tidak sesuai untuk akun ${user.username}`
            });
            throw new AppError("Nama pengguna atau kata sandi salah", 401);
        }

        if (!user.isActive) {
            await AuditLogService.record({
                ...baseMeta,
                userId: user.id,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                riskLevel: AuditRiskLevel.SENSITIF,
                isSuccess: false,
                description: `Login operator ditolak: akun ${user.username} sedang dinonaktifkan`
            });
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

        await AuditLogService.record({
            ...baseMeta,
            userId: user.id,
            actionCategory: AUDIT_CATEGORIES.AUTH,
            riskLevel: AuditRiskLevel.NORMAL,
            isSuccess: true,
            description: `Login operator berhasil untuk akun ${user.username} (sesi aktif sebelumnya dicabut)`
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

export default AuthService;