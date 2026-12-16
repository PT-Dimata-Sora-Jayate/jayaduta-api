import { Router } from "express";
import { PublicController } from "../controller/public-controller";
import { validate } from "../middleware/validate";
import {
    listServicesSchema,
    serviceDetailSchema,
    listAnnouncementsSchema,
    announcementDetailSchema,
} from "../validation/public-validation";

const router = Router();

router.get("/services", validate(listServicesSchema), PublicController.listServices);
router.get("/services/:id", validate(serviceDetailSchema), PublicController.getServiceDetail);
router.get("/announcements", validate(listAnnouncementsSchema), PublicController.listAnnouncements);
router.get("/announcements/:id", validate(announcementDetailSchema), PublicController.getAnnouncementDetail);
router.get("/public/office-info", PublicController.getOfficeInfo);

export default router;