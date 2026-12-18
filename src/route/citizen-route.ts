import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { validate } from "../middleware/validate";
import { CitizenController } from "../controller/citizen-controller";
import {
    citizenPaginationSchema,
    listCitizenApplicationsSchema,
    citizenApplicationIdSchema,
    citizenDocumentIdSchema,
    submitCitizenReviewSchema,
} from "../validation/citizen-validation";

const router = Router();

router.use(authenticate, authorize("MASYARAKAT"));

router.get("/dashboard", CitizenController.getDashboard);
router.get("/applications", validate(listCitizenApplicationsSchema), CitizenController.listApplications);
router.get("/applications/:id", validate(citizenApplicationIdSchema), CitizenController.getApplicationDetail);
router.get("/applications/:id/timeline", validate(citizenApplicationIdSchema), CitizenController.getApplicationTimeline);
router.get("/applications/:id/review-form", validate(citizenApplicationIdSchema), CitizenController.getReviewForm);
router.post("/applications/:id/review", validate(submitCitizenReviewSchema), CitizenController.submitReview);

router.get("/documents", validate(citizenPaginationSchema), CitizenController.listDocuments);
router.get("/documents/:docId/preview", validate(citizenDocumentIdSchema), CitizenController.previewDocument);
router.get("/documents/:docId/download", validate(citizenDocumentIdSchema), CitizenController.downloadDocument);

router.get("/reviews", validate(citizenPaginationSchema), CitizenController.listReviews);

export default router;