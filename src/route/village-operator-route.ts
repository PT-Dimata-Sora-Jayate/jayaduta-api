import {Router} from "express";
import {authenticate} from "../middleware/authenticate";
import {authorizeRole} from "../middleware/authorize-role";
import {validate} from "../middleware/validate";
import {VillageOperatorController} from "../controller/village-operator-controller";
import { uploadAvatar } from "../middleware/upload-avatar";
import {
    updateAccountProfileSchema, updateNotificationPreferencesSchema, logoutVillageOperatorSchema,
    getApplicationsQueueSchema, getServiceListSchema
} from "../validation/village-operator-validation";

const router = Router();

const allowedRole: string[] = ["OPERATOR_DESA", "OPERATOR DESA"];
const forbiddenMessage: string = "Akses ditolak. Halaman ini khusus untuk Operator Desa";

router.get("/dashboard", authenticate, authorizeRole(allowedRole, forbiddenMessage), VillageOperatorController.getDashboard);
router.get("/account", authenticate, authorizeRole(allowedRole, forbiddenMessage), VillageOperatorController.getAccount);
router.put("/account", authenticate,
    authorizeRole(allowedRole, forbiddenMessage),
    uploadAvatar,
    (req, _res, next) => {
        if (req.file && req.body && typeof req.body === "object") {
            req.body.avatar = {
                fieldname: req.file.fieldname,
                originalname: req.file.originalname,
                mimetype: req.file.mimetype,
                size: req.file.size,
                path: req.file.path,
                filename: req.file.filename
            };
        }
        next();
    },
    validate(updateAccountProfileSchema),
    VillageOperatorController.updateAccount
);

router.patch("/account/notifications-preferences", authenticate,
    authorizeRole(allowedRole, forbiddenMessage), validate(updateNotificationPreferencesSchema),
    VillageOperatorController.updateNotificationPreferences
);

router.post("/auth/logout", authenticate,
    authorizeRole(allowedRole, forbiddenMessage),
    validate(logoutVillageOperatorSchema), VillageOperatorController.logout
);

router.get("/applications/queue", authenticate,
    authorizeRole(allowedRole, forbiddenMessage),
    validate(getApplicationsQueueSchema), VillageOperatorController.getApplicationsQueue
);

router.get("/services", authenticate, authorizeRole(allowedRole, forbiddenMessage), validate(getServiceListSchema), VillageOperatorController.getServiceList);

export default router;