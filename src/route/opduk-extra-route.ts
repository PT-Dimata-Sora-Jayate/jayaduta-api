import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { validate } from "../middleware/validate";
import { uploadDocumentMiddleware, uploadPhotoMiddleware } from "../middleware/upload";
import { OpdukExtraController } from "../controller/opduk-extra-controller";
import { opdukListQuerySchema, opdukApplicationIdSchema } from "../validation/opduk-validation";
import {
    opdukCompletedQuerySchema,
    opdukCorrectionQuerySchema,
    opdukResultDocParamsSchema,
    opdukReportQuerySchema,
    opdukNotificationPrefSchema,
    opdukActivityLogsQuerySchema,
} from "../validation/opduk-extra-validation";

const router = Router();

router.use(authenticate, authorize("OPERATOR_DUKCAPIL"));

// 5.6 Berkas SIAK & 5.7 Selesai
router.get("/applications/siak", validate(opdukListQuerySchema), OpdukExtraController.listSiak);
router.get("/applications/completed", validate(opdukCompletedQuerySchema), OpdukExtraController.listCompleted);

router.get("/applications/:id/result-documents", validate(opdukApplicationIdSchema), OpdukExtraController.getResultDocuments);
router.post(
    "/applications/:id/result-documents",
    validate(opdukApplicationIdSchema),
    uploadDocumentMiddleware.single("file"),
    OpdukExtraController.uploadResultDocument
);
router.put(
    "/applications/:id/result-documents/:docId",
    validate(opdukResultDocParamsSchema),
    uploadDocumentMiddleware.single("file"),
    OpdukExtraController.replaceResultDocument
);
router.post("/applications/:id/forward", validate(opdukApplicationIdSchema), OpdukExtraController.forwardApplication);

// 5.8 Usulan Perbaikan
router.get("/correction-proposals", validate(opdukCorrectionQuerySchema), OpdukExtraController.listCorrectionProposals);
router.get("/applications/:id/correction", validate(opdukApplicationIdSchema), OpdukExtraController.getCorrectionDetail);
router.put(
    "/applications/:id/correction",
    validate(opdukApplicationIdSchema),
    uploadDocumentMiddleware.any(),
    OpdukExtraController.submitCorrection
);

// 5.9 Laporan
router.get("/reports", validate(opdukReportQuerySchema), OpdukExtraController.getReports);
router.get("/reports/export", validate(opdukReportQuerySchema), OpdukExtraController.exportReports);

// 5.10 Pengaturan Akun
router.get("/account", OpdukExtraController.getAccount);
router.patch("/account", uploadPhotoMiddleware.single("photo"), OpdukExtraController.updateAccount);
router.get("/account/notification-preferences", OpdukExtraController.getNotificationPreferences);
router.put("/account/notification-preferences", validate(opdukNotificationPrefSchema), OpdukExtraController.updateNotificationPreferences);
router.get("/account/activity-logs", validate(opdukActivityLogsQuerySchema), OpdukExtraController.getActivityLogs);

export default router;