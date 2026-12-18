import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { validate } from "../middleware/validate";
import { OpdukController } from "../controller/opduk-controller";
import {
    opdukListQuerySchema,
    opdukApplicationIdSchema,
    opdukDocumentIdSchema,
    opdukReviewSchema,
} from "../validation/opduk-validation";

const router = Router();

router.use(authenticate, authorize("OPERATOR_DUKCAPIL"));

router.get("/dashboard", OpdukController.getDashboard);

router.get("/applications/queue", validate(opdukListQuerySchema), OpdukController.listQueue);
router.get("/applications/revisions", validate(opdukListQuerySchema), OpdukController.listRevisions);
router.get("/applications/validated", validate(opdukListQuerySchema), OpdukController.listValidated);

router.get("/applications/:id", validate(opdukApplicationIdSchema), OpdukController.getApplicationDetail);
router.post("/applications/:id/review", validate(opdukReviewSchema), OpdukController.reviewApplication);
router.post("/applications/:id/process-siak", validate(opdukApplicationIdSchema), OpdukController.processSiak);

router.get("/documents/:docId/preview", validate(opdukDocumentIdSchema), OpdukController.previewDocument);
router.get("/documents/:docId/download", validate(opdukDocumentIdSchema), OpdukController.downloadDocument);

export default router;