import nodemailer, { Transporter } from "nodemailer";

export type OtpPurposeType = "LOGIN_NEW_DEVICE" | "SESSION_EXPIRED" | "RESET_PASSWORD";

export interface SendOtpEmailParams {
    to: string;
    fullName?: string | null;
    otpCode: string;
    expiresInSeconds: number;
    purpose: OtpPurposeType;
}

function createMailTransporter(): Transporter {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === "true" || port === 465;

    return nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port,
        secure,
        auth:
            process.env.SMTP_USER && process.env.SMTP_PASS
                ? {
                    user: process.env.SMTP_USER,
                    pass: process.env.SMTP_PASS
                }
                : undefined
    });
}

function buildOtpEmailContent(params: SendOtpEmailParams): {
    subject: string;
    text: string;
    html: string;
} {
    const { fullName, otpCode, expiresInSeconds, purpose } = params;
    const expiresInMinutes = Math.max(1, Math.round(expiresInSeconds / 60));
    const greeting = fullName ? `Halo ${fullName},` : "Halo,";

    let subject = "Kode OTP Verifikasi - Jayaduta";
    let reasonText = "Anda meminta kode OTP untuk verifikasi akun.";

    if (purpose === "LOGIN_NEW_DEVICE") {
        subject = "Kode OTP Verifikasi Perangkat Baru - Jayaduta";
        reasonText = "terdeteksi upaya login dari perangkat baru atau perangkat yang belum terpercaya.";
    } else if (purpose === "SESSION_EXPIRED") {
        subject = "Kode OTP Verifikasi Sesi Login - Jayaduta";
        reasonText = "sesi login Anda sebelumnya telah berakhir atau tidak aktif.";
    } else if (purpose === "RESET_PASSWORD") {
        subject = "Kode OTP Reset Kata Sandi - Jayaduta";
        reasonText = "kami menerima permintaan untuk mengatur ulang kata sandi akun Anda.";
    }

    const text = [
        greeting,
        "",
        `Kode OTP Anda adalah: ${otpCode}`,
        `Kode ini berlaku selama ${expiresInMinutes} menit (${expiresInSeconds} detik) karena ${reasonText}`,
        "",
        "Jika Anda tidak merasa melakukan permintaan ini, abaikan email ini dan jangan bagikan kode kepada siapa pun."
    ].join("\n");

    const html = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
            <p>${greeting}</p>
            <p>Kode OTP Anda untuk melanjutkan proses di <strong>Jayaduta</strong> adalah:</p>
            <p style="font-size: 24px; font-weight: bold; letter-spacing: 6px; margin: 16px 0;">
                ${otpCode}
            </p>
            <p>
                Kode ini berlaku selama <strong>${expiresInMinutes} menit</strong> (${expiresInSeconds} detik)
                karena ${reasonText}
            </p>
            <p style="font-size: 12px; color: #6b7280;">
                Jika Anda tidak merasa melakukan permintaan ini, abaikan email ini dan jangan bagikan kode kepada siapa pun.
            </p>
        </div>
    `.trim();

    return { subject, text, html };
}

export class MailService {
    private static transporter: Transporter | null = null;

    private static getTransporter(): Transporter {
        if (!this.transporter) this.transporter = createMailTransporter();
        return this.transporter;
    }

    public static async sendOtpEmail(params: SendOtpEmailParams): Promise<void> {
        const from = process.env.MAIL_FROM || process.env.SMTP_USER || '"Jayaduta" <no-reply@jayaduta.go.id>';
        const { subject, text, html } = buildOtpEmailContent(params);

        await this.getTransporter().sendMail({
            from,
            to: params.to,
            subject,
            text,
            html
        });
    }
}