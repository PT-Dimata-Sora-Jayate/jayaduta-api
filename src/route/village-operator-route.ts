import {Router} from "express";
import {authenticate} from "../middleware/authenticate";
import {validate} from "../middleware/validate";
import {VillageOperatorController} from "../controller/village-operator-controller";
import {
    updateAccountProfileSchema, updateNotificationPreferencesSchema, logoutVillageOperatorSchema,
    getApplicationsQueueSchema, getServiceListSchema, getSubServicesSchema
} from "../validation/village-operator-validation";
import {authorize} from "../middleware/authorize";
import {uploadPhotoMiddleware} from "../middleware/upload";

const router = Router();
router.use(authenticate, authorize("OPERATOR_DESA"));

router.get("/dashboard", VillageOperatorController.getDashboard);
router.get("/account", VillageOperatorController.getAccount);
router.put("/account", uploadPhotoMiddleware.single("avatar"), validate(updateAccountProfileSchema), VillageOperatorController.updateAccount);
router.patch("/account/notifications-preferences", validate(updateNotificationPreferencesSchema), VillageOperatorController.updateNotificationPreferences);
router.post("/auth/logout", validate(logoutVillageOperatorSchema), VillageOperatorController.logout);
router.get("/applications/queue", validate(getApplicationsQueueSchema), VillageOperatorController.getApplicationsQueue);
router.get("/services", validate(getServiceListSchema), VillageOperatorController.getServiceList);
router.get("/services/:serviceId/sub-services", validate(getSubServicesSchema), VillageOperatorController.getSubServices);

export default router;