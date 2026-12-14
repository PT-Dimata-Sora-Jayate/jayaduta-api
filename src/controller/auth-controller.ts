import { Request, Response, NextFunction } from 'express';
import AuthService from '../service/auth-service';
import {VerifyOtpInput, ForgotPasswordInput, VerifyResetOtpInput, ResetPasswordInput, OperatorLoginInput} from "../validation/auth-validation";
import {loginSchema} from "../validation/auth-validation";
import { AppError } from "../util/app-error";

export class AuthController {
    // POST /api/v1/auth/register
    public static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const user = await AuthService.register({
                body: req.body
            });
            res.status(201).json({
                message: 'Registrasi berhasil. Silahkan masuk menggunakan NIK atau Email anda',
                data: user,
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/auth/login
    public static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await AuthService.login({
                body: {
                    ...req.body,
                    deviceFingerprint: req.header("x-device-fingerprint"),
                    deviceInfo: req.header("user-agent"),
                    ipAddress: req.ip
                }
            });

            res.status(200).json({
                message: result.message,
                data: result.data
            })
        } catch (error) {
            next(error)
        }
    }

    // POST /api/v1/auth/verify-otp
    public static async verifyOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if (!req.user) {
                return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
            }

            const deviceFingerprint = req.header("x-device-fingerprint")?.trim();
            if (!deviceFingerprint) {
                return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
            }

            const otpCode = req.body?.otp_code;

            const result = await AuthService.verifyOtp({
                userId: req.user.userId,
                ...(req.user.purpose === "LOGIN_OTP" ? { purpose: req.user.purpose } : {}),
                deviceFingerprint,
                otpCode,
                deviceInfo: req.header("user-agent") ?? null,
                ipAddress: req.ip ?? null
            });

            res.status(200).json({
                message: "Verifikasi OTP berhasil, login berhasil",
                data: result
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/auth/resend-otp
    public static async resendOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            if (!req.user) {
                return next(new AppError("Sesi verifikasi tidak valid atau telah berakhir, silakan login ulang", 401));
            }

            const result = await AuthService.resendOtp({
                userId: req.user.userId,
                ...(req.user.purpose ? { purpose: req.user.purpose } : {})
            });

            res.status(200).json({
                message: "Kode OTP baru telah dikirim ulang melalui Email",
                data: result
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/users/forgot-password
    public static async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const email = req.body?.email as string;

            const result = await AuthService.forgotPassword({email});

            res.status(200).json({
                message: "Kode OTP untuk pengaturan ulang kata sandi telah dikirim ke email Anda",
                data: result
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/auth/verify-reset-otp
    public static async verifyResetOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const otpSessionId = req.body?.otp_session_id as string;
            const otpCode = req.body?.otp_code as string;

            const result = await AuthService.verifyResetOtp({
                otpSessionId,
                otpCode
            });

            res.status(200).json({
                message: "Kode OTP berhasil diverifikasi. Silahkan masukkan kata sandi baru Anda",
                data: result
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/auth/reset-password
    public static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const resetToken = req.body?.reset_token as string;
            const newPassword = req.body?.new_password as string;

            await AuthService.resetPassword({
                resetToken,
                newPassword
            });

            res.status(200).json({
                message: "Kata sandi berhasil diperbarui. Silahkan masuk menggunakan kata sandi baru Anda"
            });
        } catch (error) {
            next(error);
        }
    }

    // POST /api/v1/auth/operator/login
    public static async operatorLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const username = req.body?.username as string;
            const password = req.body?.password as string;

            const rawFingerprint = req.header("x-device-fingerprint")?.trim();
            const userAgent = req.header("user-agent") ?? "unknown-browser";
            const ipAddress = req.ip ?? "unknown-ip";
            const deviceFingerprint = rawFingerprint && rawFingerprint.length > 0
                ? rawFingerprint
                : `${userAgent}::${ipAddress}`;

            const result = await AuthService.operatorLogin({
                username,
                password,
                deviceFingerprint,
                deviceInfo: req.header("user-agent") ?? null,
                ipAddress: req.ip ?? null
            });

            res.status(200).json({
                message: "Login berhasil",
                data: result
            });
        } catch (error) {
            next(error);
        }
    }
}