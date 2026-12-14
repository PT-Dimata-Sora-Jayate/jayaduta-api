import { Request, Response, NextFunction } from "express";
import { ZodType } from "zod";

export const validate = (schema: ZodType) =>
    async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
        try {
            const headerFingerprint = req.header("x-device-fingerprint")?.trim();
            const headerDeviceInfo = req.header("user-agent")?.trim();
            const ipAddress = req.ip?.trim();

            const normalizedBody =
                req.body && typeof req.body === "object"
                    ? {
                        ...req.body,
                        ...(headerFingerprint !== undefined
                            ? { deviceFingerprint: headerFingerprint }
                            : {}),
                        ...(headerDeviceInfo !== undefined && !("deviceInfo" in req.body)
                            ? { deviceInfo: headerDeviceInfo }
                            : {}),
                        ...(ipAddress !== undefined && !("ipAddress" in req.body)
                            ? { ipAddress }
                            : {}),
                    }
                    : req.body;

            const parsed = await schema.parseAsync({
                body: normalizedBody,
                query: req.query,
                params: req.params,
            });

            // Simpan hasil parse (termasuk hasil .trim()) ke req.body
            if (parsed && typeof parsed === "object" && "body" in parsed) {
                req.body = (parsed as { body: typeof req.body }).body;
            }

            next();
        } catch (error) {
            next(error);
        }
    };