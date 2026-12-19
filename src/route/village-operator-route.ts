import {Router} from "express";
import {authenticate} from "../middleware/authenticate";
import {authorizeRole} from "../middleware/authorize-role";
import {validate} from "../middleware/validate";
import {VillageOperatorController} from "../controller/village-operator-controller";
import { uploadAvatar } from "../middleware/upload-avatar";
import { updateAccountProfileSchema, updateNotificationPreferencesSchema, logoutVillageOperatorSchema,
         getApplicationsQueueSchema} from "../validation/village-operator-validation";

const router = Router();

router.get("/dashboard", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR_DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    VillageOperatorController.getDashboard
);

router.get("/account", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR_DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    VillageOperatorController.getAccount
);

router.put("/account", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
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
    authorizeRole(["OPERATOR_DESA", "OPERATOR DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    validate(updateNotificationPreferencesSchema),
    VillageOperatorController.updateNotificationPreferences
);

router.post("/auth/logout", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    validate(logoutVillageOperatorSchema), VillageOperatorController.logout
);

router.get("/applications/queue", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    validate(getApplicationsQueueSchema), VillageOperatorController.getApplicationsQueue
);

export default router;