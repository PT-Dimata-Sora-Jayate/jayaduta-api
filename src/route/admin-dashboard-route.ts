
import { Router } from "express";

import {
    getAdminAccountController,
    getAdminDashboardController,
    updateAdminAccountController,
} from "../controller/admin-dashboard-controller";

import { authenticate } from "../middleware/authenticate";
import { requireSystemAdmin } from "../middleware/authorize";
import { uploadPhotoMiddleware } from "../middleware/upload";
const router = Router();

router.get(
    "/dashboard",
    authenticate,
    requireSystemAdmin,
    getAdminDashboardController
);

router.get(
    "/account",
    authenticate,
    requireSystemAdmin,
    getAdminAccountController
);

router.put(
    "/account",
    authenticate,
    requireSystemAdmin,
    uploadPhotoMiddleware.single("avatar"),
    updateAdminAccountController
);

export default router;
