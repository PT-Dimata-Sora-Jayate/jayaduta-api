import {AuditRiskLevel} from "@prisma/client";
import {prisma} from "../config/prisma";
import {AUDIT_CATEGORIES} from "../util/audit-categories";

export interface CreateAuditLogInput {
    userId?: string | null;
    actionCategory: string;
    moduleName: string;
    referenceNumber?: string | null;
    riskLevel?: AuditRiskLevel;
    isSuccess: boolean;
    description: string;
    ipAddress?: string | null;
    ipLocation?: string | null;
    userAgent?: string | null;
}

const FAILED_PASSWORD_WINDOW_MINUTES = 30;
const ANOMALY_CONSECUTIVE_PASSWORD_FAILURES = 5; // > 5 kali menjadi ANOMALI

export function maskNik(nik: string): string {
    const clean = nik.trim();
    if(clean.length < 8) return "****";
    return clean.slice(0, 4) + "********" + clean.slice(-4);
}

export function maskIdentifier(rawIdentifier: string): string {
    const trimmed = rawIdentifier.trim();
    if(/^\d{16}$/.test(trimmed)) return "NIK " + maskNik(trimmed);

    const atIndex = trimmed.indexOf("@");
    if(atIndex > 1){
        const local = trimmed.slice(0, atIndex);
        const domain = trimmed.slice(atIndex);
        return local[0] + "***" + local.slice(-1) + domain;
    }
    return trimmed.slice(0, 3) + "***";
}

export class AuditLogService {
    public static async resolvePasswordFailureRiskLevel(
        userId: string,
        currentTime: Date = new Date()
    ): Promise<{ riskLevel: AuditRiskLevel; consecutiveCount: number }> {
        const windowStart = new Date(
            currentTime.getTime() - FAILED_PASSWORD_WINDOW_MINUTES * 60 * 1000
        );

        const recentAuthLogs = await prisma.auditLog.findMany({
            where: {
                userId,
                actionCategory: AUDIT_CATEGORIES.AUTH,
                createdAt: { gte: windowStart }
            },
            orderBy: { createdAt: "desc" },
            take: 25,
            select: {
                isSuccess: true,
                description: true
            }
        });

        // Termasuk percobaan password gagal yang sedang terjadi saat ini
        let consecutivePasswordFailures = 1;

        for (const log of recentAuthLogs) {
            if (log.isSuccess) {
                break;
            }
            const isPasswordFailure =
                !log.isSuccess && log.description.toLowerCase().includes("kata sandi salah");
            if (isPasswordFailure) {
                consecutivePasswordFailures += 1;
            } else {
                break;
            }
        }

        const riskLevel =
            consecutivePasswordFailures > ANOMALY_CONSECUTIVE_PASSWORD_FAILURES
                ? AuditRiskLevel.ANOMALI
                : AuditRiskLevel.NORMAL;

        return {
            riskLevel,
            consecutiveCount: consecutivePasswordFailures
        };
    }

    public static async record(input: CreateAuditLogInput): Promise<void> {
        try {
            await prisma.auditLog.create({
                data: {
                    userId: input.userId ?? null,
                    actionCategory: input.actionCategory,
                    moduleName: input.moduleName,
                    referenceNumber: input.referenceNumber ?? null,
                    riskLevel: input.riskLevel ?? AuditRiskLevel.NORMAL,
                    isSuccess: input.isSuccess,
                    description: input.description,
                    ipAddress: input.ipAddress ?? null,
                    ipLocation: input.ipLocation ?? null,
                    userAgent: input.userAgent ?? null
                }
            });
        } catch(error) {
            console.log("[AuditLogService.record] Gagal menyimpan audit log : ", error);
        }
    }
}